import { escHtml, gdriveImgUrl } from './utils.js';

const labels = {
  name: 'Name', voice: 'Voice part', phone: 'Phone', email: 'Email',
  birthday: 'Birthday', age: 'Age', next: 'Next birthday',
  joined: 'Joined choir', service: 'Service', role: 'Role', status: 'Status',
};
const views = {
  'All members': ['voice', 'email', 'role', 'status'],
  Contacts: ['voice', 'phone', 'email'],
  Birthdays: ['birthday', 'age', 'next'],
  Membership: ['joined', 'service', 'status'],
};
const contacts = ['phone', 'email'];
const profileFields = [...contacts, 'birthday', 'joined'];
const dateFormat = new Intl.DateTimeFormat('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
const digits = value => value.replace(/\D/g, '');
const byId = id => document.getElementById(id);

function elapsedMonths(start, today) {
  if (!start || start > today) return null;
  return (today.getFullYear() - start.getFullYear()) * 12 +
    today.getMonth() - start.getMonth() - Number(today.getDate() < start.getDate());
}

function untilBirthday(birth, today) {
  if (!birth || birth > today) return null;
  // Compare calendar days without daylight saving offsets.
  const year = today.getFullYear();
  const now = Date.UTC(year, today.getMonth(), today.getDate());
  const anniversary = y => Date.UTC(y, birth.getMonth(), birth.getDate());
  const next = anniversary(year);
  return ((next < now ? anniversary(year + 1) : next) - now) / 86400000;
}

function memberRow(member, today) {
  const birthday = member.birthday ? new Date(member.birthday + 'T00:00:00') : null;
  const joined = member.joined_choir_date ? new Date(member.joined_choir_date + 'T00:00:00') : null;
  const months = elapsedMonths(birthday, today);
  return {
    member, name: member.full_name || '', voice: member.voice_part,
    phone: member.contact_number?.trim() || '', email: member.email?.trim() || '',
    birthday, joined, age: months === null ? null : Math.floor(months / 12),
    next: untilBirthday(birthday, today), service: elapsedMonths(joined, today),
    role: member.role, status: member.status,
  };
}

export function createDirectory({ cap, badgeRole, badgeStatus }) {
  const search = byId('member-search');
  const voice = byId('voice-filter');
  const status = byId('status-filter');
  const range = byId('date-filter');
  const missing = byId('missing-filter');
  const mobileSort = byId('mobile-sort');
  const options = byId('column-options');
  const feedback = byId('copy-status');
  let members = [];
  let results = [];
  let view, columns, sort, direction;

  function matches(row, query, today) {
    if (voice.value && voice.value !== row.voice) return false;
    if (status.value && status.value !== row.status) return false;
    if (missing.value === 'any' ? profileFields.every(key => row[key]) : missing.value && row[missing.value]) return false;
    if (query && ![row.name, row.email, row.phone].some(value => value.toLowerCase().includes(query)) &&
        !(/^[+()\d\s.-]+$/.test(query) && digits(query) && digits(row.phone).includes(digits(query)))) return false;
    switch (range.value) {
      case '': return true;
      case 'soon': return row.next !== null && row.next < 30;
      case 'month': return row.birthday?.getMonth() === today.getMonth();
      case 'year': return row.joined?.getFullYear() === today.getFullYear();
      case 'five': return row.service >= 60;
      default: return row.birthday?.getMonth() === Number(range.value);
    }
  }

  function compare(a, b) {
    const x = a[sort], y = b[sort];
    if (x == null || x === '') return y == null || y === '' ? 0 : 1;
    if (y == null || y === '') return -1;
    const delta = typeof x === 'string' ? x.localeCompare(y) : x - y;
    return direction * delta || a.name.localeCompare(b.name);
  }

  function cell(row, key, index) {
    const value = row[key];
    if (value == null || value === '') return '—';
    switch (key) {
      case 'name': {
        const photo = row.member.profile_photo_url;
        const image = photo ? `<img src="${escHtml(gdriveImgUrl(photo))}" alt="" loading="lazy" onerror="this.hidden=true">` : '';
        return `<strong>${image}${escHtml(value)}</strong>`;
      }
      case 'phone':
      case 'email': {
        const href = key === 'phone' ? 'tel:' + value.replace(/[^+\d]/g, '') : 'mailto:' + encodeURIComponent(value).replace('%40', '@');
        return `<a href="${href}">${escHtml(value)}</a> <button class="copy-one" data-copy="${key}" data-index="${index}" aria-label="Copy ${labels[key]} for ${escHtml(row.name)}">Copy</button>`;
      }
      case 'birthday':
      case 'joined': return dateFormat.format(value);
      case 'next': return value === 0 ? '<b>Today</b>' : value === 1 ? 'Tomorrow' : `In ${value} days`;
      case 'service': {
        const years = Math.floor(value / 12);
        const months = value % 12;
        if (!value) return '&lt;1 mo';
        return [years && years + ' yr', months && months + ' mo'].filter(Boolean).join(' ');
      }
      case 'role': return badgeRole(value);
      case 'status': return badgeStatus(value);
      case 'voice': return escHtml(cap(value));
      default: return value;
    }
  }

  function render() {
    const today = new Date();
    const query = search.value.trim().toLowerCase();
    results = (members || []).map(m => memberRow(m, today)).filter(row => matches(row, query, today)).sort(compare);
    feedback.textContent = '';
    byId('member-count').textContent = members ? `Showing ${results.length} of ${members.length} members` : '';
    byId('members-empty').style.display = results.length ? 'none' : 'block';
    byId('members-empty').querySelector('p').textContent = !members ? 'Could not load members. Reload to try again.' :
      members.length ? 'No members match these filters.' : 'No approved members yet.';
    byId('members-table-wrap').style.display = results.length ? 'block' : 'none';
    byId('bulk-copy').innerHTML = contacts.filter(key => columns.includes(key) && results.some(row => row[key]))
      .map(key => `<button class="btn btn-outline btn-sm" data-copy="${key}">Copy all ${key === 'phone' ? 'numbers' : 'emails'}</button>`).join('');
    const keys = ['name', ...columns];
    byId('member-head').innerHTML = '<tr>' + keys.map(key => {
      const active = sort === key;
      const order = direction === 1 ? 'ascending' : 'descending';
      return `<th scope="col" aria-sort="${active ? order : 'none'}"><button data-sort="${key}">${labels[key]} ${active ? direction === 1 ? '↑' : '↓' : '↕'}</button></th>`;
    }).join('') + '<th scope="col">Actions</th></tr>';
    mobileSort.replaceChildren(...keys.flatMap(key => [1, -1].map(d =>
      new Option(`Sort by ${labels[key]} ${d === 1 ? '↑' : '↓'}`, key + ':' + d))));
    mobileSort.value = sort + ':' + direction;
    byId('members-tbody').innerHTML = results.map((row, index) => {
      const m = row.member;
      return `<tr class="${view === 'Birthdays' && row.next === 0 ? 'birthday-today' : ''}">
        ${keys.map(key => `<td data-label="${labels[key]}"><div>${cell(row, key, index)}</div></td>`).join('')}
        <td><div class="actions">
          <button class="btn btn-outline btn-sm js-view" data-id="${escHtml(m.id)}">View</button>
          <button class="btn btn-outline btn-sm js-edit" data-id="${escHtml(m.id)}"
            data-name="${escHtml(row.name)}" data-role="${escHtml(row.role)}"
            data-status="${escHtml(row.status)}" data-joined="${escHtml(m.joined_choir_date)}">Edit</button>
        </div></td>
      </tr>`;
    }).join('');
  }


  function showColumns() {
    options.innerHTML = Object.keys(labels).slice(1).map(key =>
      `<label><input type="checkbox" value="${key}" ${columns.includes(key) ? 'checked' : ''}> ${labels[key]}</label>`
    ).join('') + '<button class="btn btn-ghost btn-sm">Restore defaults</button>';
  }

  function selectView(name) {
    view = name;
    for (const button of byId('views').children) {
      button.setAttribute('aria-pressed', String(button.textContent === view));
    }
    columns = views[view];
    try {
      const saved = JSON.parse(localStorage.getItem('svc-columns-' + view));
      if (Array.isArray(saved)) columns = Object.keys(labels).slice(1).filter(key => saved.includes(key));
    } catch { /* Storage can be unavailable in private browsing. */ }
    showColumns();
    sort = view === 'Birthdays' && columns.includes('next') ? 'next' :
      view === 'Membership' && columns.includes('joined') ? 'joined' : 'name';
    direction = sort === 'joined' ? -1 : 1;
    range.hidden = !['Birthdays', 'Membership'].includes(view);
    range.replaceChildren(new Option(view === 'Birthdays' ? 'All birthdays' : 'All join dates', ''));
    if (view === 'Birthdays') {
      range.add(new Option('Next 30 days', 'soon'));
      range.add(new Option('This month', 'month'));
      for (let month = 0; month < 12; month++) {
        range.add(new Option(new Date(2000, month, 1).toLocaleString('en', { month: 'long' }), month));
      }
    } else if (view === 'Membership') {
      range.add(new Option('Joined this year', 'year'));
      range.add(new Option('5+ years of service', 'five'));
    }
    render();
  }

  function saveColumns() {
    try {
      localStorage.setItem('svc-columns-' + view, JSON.stringify(columns));
    } catch { /* Keep in-memory selections usable without storage. */ }
    if (!columns.includes(sort)) {
      sort = 'name';
      direction = 1;
    }
    render();
  }

  options.onchange = () => {
    columns = [...options.querySelectorAll(':checked')].map(input => input.value);
    saveColumns();
  };
  options.onclick = event => {
    if (!event.target.closest('button')) return;
    columns = views[view];
    showColumns();
    saveColumns();
  };
  document.addEventListener('click', event => {
    if (!event.target.closest('#columns')) byId('columns').open = false;
  });
  byId('columns').onkeydown = event => {
    if (event.key === 'Escape') {
      byId('columns').open = false;
      byId('columns').querySelector('summary').focus();
    }
  };
  for (const name of Object.keys(views)) {
    const button = document.createElement('button');
    button.textContent = name;
    button.onclick = () => selectView(name);
    byId('views').append(button);
  }
  byId('member-head').onclick = event => {
    const key = event.target.dataset.sort;
    if (!key) return;
    direction = sort === key ? -direction : 1;
    sort = key;
    render();
    byId('member-head').querySelector(`[data-sort="${key}"]`).focus();
  };
  mobileSort.onchange = () => {
    const [key, order] = mobileSort.value.split(':');
    sort = key;
    direction = Number(order);
    render();
  };
  byId('directory-filters').oninput = render;
  byId('clear-filters').onclick = () => {
    for (const control of [search, voice, status, missing, range]) control.value = '';
    render();
  };
  byId('directory').addEventListener('click', async event => {
    const button = event.target.closest('[data-copy]');
    if (!button) return;
    const { copy, index } = button.dataset;
    const rows = index === undefined ? results : [results[index]];
    const values = rows.map(row => row[copy]).filter(Boolean);
    try {
      await navigator.clipboard.writeText(values.join(copy === 'email' ? ', ' : '\n'));
      feedback.textContent = `Copied ${values.length} ${copy === 'phone' ? 'phone number' : 'email'}${values.length === 1 ? '' : 's'}.`;
    } catch {
      feedback.textContent = 'Clipboard unavailable. Select the text to copy it manually.';
    }
  });

  selectView('All members');
  return {
    setMembers(data) {
      members = data;
      for (const [select, key] of [[voice, 'voice_part'], [status, 'status']]) {
        const previous = select.value;
        select.length = 1;
        const values = new Set((data || []).map(member => member[key]).filter(Boolean));
        for (const value of [...values].sort()) select.add(new Option(cap(value), value));
        if (values.has(previous)) select.value = previous;
      }
      render();
    },
  };
}

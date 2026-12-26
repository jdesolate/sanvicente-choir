const titles = [
  'Faithful Flame Award', 'Rehearsal Anchor Award', 'Heart of the Community Award',
  'Digital Herald Award', 'Faithful Presence Award', '10+ Years of Faithful Service',
  '5+ Years of Faithful Service', '2+ Years of Faithful Service',
];
const table = 'year_end_certificates';
const original = 'b3c4d899ab8ba57a7817e2cc2bd20be4532dd212257d88f9396906a538e82cac';

function milestone(date) {
  if (!date) return null;
  if (date <= '2016-12-27') return 6;
  if (date <= '2021-12-27') return 7;
  if (date <= '2024-12-27') return 8;
  return null;
}

function add(parent, tag, text = '') {
  const element = document.createElement(tag);
  element.textContent = text;
  parent.append(element);
  return element;
}

function button(parent, text, action) {
  const el = add(parent, 'button', text);
  el.className = 'btn btn-outline';
  el.type = 'button';
  el.onclick = async () => {
    el.disabled = true;
    try {
      await action();
    } catch (error) {
      alert(error instanceof Error ? error.message : 'Could not complete the request. Please retry.');
    } finally {
      el.disabled = false;
    }
  };
  return el;
}

async function query(request) {
  const { data, error } = await request;
  if (error) throw new Error('Certificate request failed. Check your access and the certificate migration.');
  return data;
}

async function download(image, award) {
  const library = 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/+esm';
  const { PDFDocument } = await import(library);
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([841.92, 595.32]);
  page.drawImage(await pdf.embedJpg(image), page.getSize());
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([await pdf.save()], { type: 'application/pdf' }));
  link.download = 'SVC 2026 - ' + titles[award - 1] + '.pdf';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

async function template(file, award) {
  if (!file || file.size !== 226315) throw new Error('Select the original eight-page 2026 certificate PDF.');
  const data = await file.arrayBuffer();
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  if (Array.from(digest, n => n.toString(16).padStart(2, '0')).join('') !== original) {
    throw new Error('Please use the original SVC_Year-End_Certificates_2026.pdf.');
  }
  const base = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/';
  const pdfjs = await import(base + 'pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs';
  const pdf = await pdfjs.getDocument({ data }).promise;
  try {
    const page = await pdf.getPage(award);
    const viewport = page.getViewport({ scale: 3 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    await page.render({ canvasContext: ctx, viewport }).promise;
    const { items } = await page.getTextContent();
    const name = items.filter(item => Math.abs(item.transform?.[5] - 332) < 2)
      .map(item => item.str).join('').trim();
    // Flatten only the name band above the original gold rule.
    ctx.scale(3, 3);
    ctx.fillStyle = 'white';
    ctx.fillRect(50, 235, 742, 37);
    return {
      name: award <= 4 ? name : '',
      personalize(value) {
        ctx.fillStyle = 'white';
        ctx.fillRect(50, 235, 742, 37);
        ctx.fillStyle = '#161412';
        ctx.font = 'italic bold 30px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.fillText(value, 420.96, 263.32, 650);
        return canvas.toDataURL('image/jpeg', 0.95);
      },
    };
  } finally {
    await pdf.destroy();
  }
}

function preview(image, award) {
  const dialog = add(document.body, 'dialog');
  dialog.className = 'cert-view';
  dialog.setAttribute('aria-label', titles[award - 1]);
  const bar = add(dialog, 'div');
  bar.className = 'cert-bar';
  add(bar, 'strong', titles[award - 1]);
  button(bar, 'Close ×', () => dialog.close());
  const img = add(dialog, 'img');
  img.src = image;
  img.alt = titles[award - 1];
  button(dialog, 'Download PDF', () => download(image, award)).className = 'btn btn-gold';
  dialog.onclose = () => dialog.remove();
  dialog.showModal();
}

function loadImage(db, member, award, published) {
  return query(db.from(table).select('image').eq('member_id', member)
    .eq('award', award).eq('published', published).single());
}

export async function initCertificates(db, profile) {
  const root = document.getElementById('certificates');
  const admin = ['admin', 'super_admin'].includes(profile.role);
  try {
    const rows = await query(db.from(table).select('award').eq('member_id', profile.id).eq('published', true).order('award'));
    if (!rows.length && !admin) return;
    root.hidden = false;
    const header = add(root, 'div');
    header.className = 'cert-bar';
    const heading = add(header, 'div');
    add(heading, 'small', 'Year-end recognition · 2026');
    add(heading, 'h3', rows.length ? 'My Certificates' : 'Certificates');
    if (admin) {
      const link = add(header, 'a', 'Manage certificates →');
      link.href = '../admin/certificates.html';
      link.className = 'btn btn-outline';
    }
    if (!rows.length) return;
    const gallery = add(root, 'div');
    gallery.className = 'cert-gallery';
    await Promise.all(rows.map(async ({ award }) => {
      const item = add(gallery, 'article');
      const thumb = button(item, 'Loading…', () => {});
      thumb.className = 'cert-thumb';
      thumb.setAttribute('aria-label', 'Preview ' + titles[award - 1]);
      add(item, 'h4', titles[award - 1]);
      async function load() {
        thumb.disabled = true;
        try {
          const { image } = await loadImage(db, profile.id, award, true);
          thumb.replaceChildren();
          const img = add(thumb, 'img');
          img.alt = titles[award - 1];
          img.src = image;
          thumb.onclick = () => preview(image, award);
          button(item, 'Download PDF ↓', () => download(image, award));
        } catch {
          thumb.textContent = 'Preview unavailable · Retry';
          thumb.onclick = load;
        } finally {
          thumb.disabled = false;
        }
      }
      await load();
    }));
  } catch {
    root.hidden = false;
    add(root, 'p', 'Certificates could not load. Refresh to try again.');
  }
}

export async function manage(db) {
  const el = id => document.getElementById(id);
  const input = id => /** @type {HTMLInputElement} */ (el(id));
  const select = id => /** @type {HTMLSelectElement} */ (el(id));
  const workspace = /** @type {HTMLFieldSetElement} */ (el('workspace'));
  const columns = 'member_id,award,published';
  const notice = el('notice');
  const title = award => titles[award - 1];
  const status = row => row.published ? 'Published' : 'Hidden';
  const selected = () => entries.filter(entry => entry.checked);
  let members, issued, design, award, current;
  let entries = [];

  async function run(action) {
    workspace.disabled = true;
    notice.textContent = '';
    try {
      await action();
    } catch (error) {
      notice.textContent = error.message || 'Something went wrong. Please try again.';
      notice.scrollIntoView({ block: 'nearest' });
    } finally {
      workspace.disabled = false;
    }
  }

  function tab(archive) {
    el('archive').hidden = !archive;
    el('wizard').hidden = archive;
    el('issued').setAttribute('aria-pressed', String(archive));
    el('issue').setAttribute('aria-pressed', String(!archive));
    if (archive) renderArchive();
  }

  function step(index) {
    ['setup', 'recipients', 'proof'].forEach((id, i) => {
      el(id).hidden = i !== index;
      el('steps').children[i].setAttribute('aria-current', i === index ? 'step' : 'false');
    });
    el('wizard').scrollIntoView({ block: 'nearest' });
  }

  function renderArchive() {
    const results = el('results');
    results.replaceChildren();
    const search = input('find').value.trim().toLowerCase();
    const category = Number(select('category').value);
    const visibility = select('visibility').value;
    for (const row of issued) {
      const name = members.find(m => m.id === row.member_id)?.full_name || 'Inactive member';
      if (!name.toLowerCase().includes(search) || (category && category !== row.award)
        || (visibility && visibility !== status(row))) continue;
      const line = add(results, 'div');
      line.className = 'cert-row';
      const info = add(line, 'div');
      add(info, 'strong', name);
      add(info, 'p', title(row.award));
      add(line, 'span', status(row)).className = row.published ? 'cert-live' : '';
      button(line, 'Preview', async () => {
        const { image } = await loadImage(db, row.member_id, row.award, row.published);
        preview(image, row.award);
      });
      const action = row.published ? 'Hide' : 'Republish';
      button(line, action, () => {
        if (!confirm(action + ' ' + title(row.award) + ' for ' + name + '?')) return;
        return run(async () => {
          await query(db.from(table).update({ published: !row.published }).eq('member_id', row.member_id)
            .eq('award', row.award).eq('published', row.published).select('award').single());
          row.published = !row.published;
          if (entries.some(entry => entry.existing === row)) step(0);
          renderArchive();
          notice.textContent = name + ' · ' + status(row);
        });
      });
    }
    el('count').textContent = results.childElementCount
      ? results.childElementCount + ' of ' + issued.length + ' certificates'
      : issued.length ? 'No matches. Try another name or filter.' : 'No certificates issued yet.';
  }

  function roster() {
    const list = el('roster');
    list.replaceChildren();
    const search = input('search').value.trim().toLowerCase();
    for (const entry of entries) {
      const { m, existing } = entry;
      if (!m.full_name.toLowerCase().includes(search) || (input('only').checked && !entry.checked)) continue;
      const label = add(list, 'label');
      const box = add(label, 'input');
      box.type = 'checkbox';
      box.checked = entry.checked;
      box.disabled = Boolean(existing?.published);
      const info = add(label, 'div');
      add(info, 'strong', m.full_name);
      add(info, 'p', [m.voice_part, award >= 6 && (m.joined_choir_date || 'No joining date')].filter(Boolean).join(' · '));
      if (existing) add(label, 'span', existing.published ? 'Issued' : 'Hidden');
      box.onchange = () => {
        entry.checked = box.checked;
        if (input('only').checked) roster();
        else updateCount();
      };
    }
    if (!list.childElementCount) add(list, 'p', 'No members match these filters.');
    updateCount();
  }

  function updateCount() {
    const count = selected().length;
    el('review').textContent = 'Review selected (' + count + ') →';
    input('review').disabled = !count;
  }

  function proof(entry) {
    current = entry;
    const queue = el('queue');
    queue.replaceChildren();
    const group = selected();
    for (const item of group) {
      const pick = button(queue, item.m.full_name, () => proof(item));
      pick.setAttribute('aria-pressed', String(entry === item));
      if (entry === item) queue.scrollTop = pick.offsetTop - queue.offsetTop;
    }
    el('proof-title').textContent = title(award);
    el('single').hidden = group.length === 1;
    el('publish').textContent = 'Publish ' + group.length + (group.length === 1 ? ' certificate' : ' certificates');
    el('replacement').textContent = entry.existing ? 'Replaces hidden ' + title(entry.existing.award) : '';
    input('printed').value = entry.name;
    refresh();
  }

  function refresh() {
    current.name = input('printed').value;
    const img = /** @type {HTMLImageElement} */ (el('proof-image'));
    img.hidden = !current.name.trim();
    if (!img.hidden) img.src = design.personalize(current.name.trim());
    input('single').disabled = img.hidden;
    input('publish').disabled = selected().some(item => !item.name.trim());
  }

  async function publish(group) {
    const replacements = group.filter(item => item.existing).length;
    const recipients = group.length === 1 ? group[0].m.full_name : group.length + ' selected members';
    if (!confirm('Publish ' + title(award) + ' to ' + recipients + '?'
      + (replacements ? ' Hidden certificates to replace — ' + replacements + '.' : ''))) return;
    let done = 0;
    for (const entry of group) {
      notice.textContent = 'Publishing ' + (done + 1) + ' of ' + group.length + '…';
      const values = { award, image: design.personalize(entry.name.trim()), published: true };
      const { existing, m } = entry;
      const request = existing
        ? db.from(table).update(values).eq('member_id', m.id).eq('award', existing.award).eq('published', false)
        : db.from(table).insert({ member_id: m.id, ...values });
      try {
        const row = await query(request.select(columns).single());
        if (existing) issued.splice(issued.indexOf(existing), 1);
        issued.unshift(row);
        entry.existing = row;
        entry.checked = false;
        done++;
      } catch {
        roster();
        proof(entry);
        throw new Error(done + ' published. Check issued certificates for ' + m.full_name + ' before retrying. Remaining recipients are selected.');
      }
    }
    notice.textContent = done === 1 ? 'Published to ' + recipients + '.' : 'Published ' + done + ' certificates.';
    if (selected().length) {
      roster();
      proof(selected()[0]);
      return;
    }
    input('find').value = select('category').value = select('visibility').value = '';
    step(0);
    tab(true);
  }

  await run(async () => {
    notice.textContent = 'Loading certificates…';
    [members, issued] = await Promise.all([
      query(db.from('profiles').select('id,full_name,joined_choir_date,voice_part')
        .in('status', ['active', 'associate']).order('full_name')),
      query(db.from(table).select(columns)),
    ]);
    titles.forEach((text, index) => {
      for (const id of ['award', 'category']) select(id).add(new Option(text, String(index + 1)));
    });
    el('issue').onclick = () => tab(false);
    el('issued').onclick = () => tab(true);
    for (const id of ['find', 'category', 'visibility']) el(id).oninput = renderArchive;
    input('search').oninput = input('only').onchange = roster;
    el('prepare').onclick = () => run(async () => {
      award = Number(select('award').value);
      notice.textContent = 'Preparing template…';
      design = await template(input('source').files[0], award);
      const matches = members.filter(m => design.name && m.full_name.toLowerCase() === design.name.toLowerCase());
      entries = members.map(m => {
        const existing = issued.find(row => row.member_id === m.id && (row.award === award || (award >= 6 && row.award >= 6)));
        const checked = !existing && (milestone(m.joined_choir_date) === award || (matches.length === 1 && matches[0] === m));
        return { m, existing, checked, name: m.full_name };
      });
      el('award-title').textContent = title(award);
      el('suggestion').textContent = award >= 6 ? 'Suggested by joining date as of December 27, 2026.'
        : award === 5 ? 'Select Faithful Presence recipients manually.' : 'Printed recipient — ' + (design.name || 'Check the PDF');
      input('search').value = '';
      input('only').checked = false;
      notice.textContent = '';
      roster();
      step(1);
    });
    el('change').onclick = () => step(0);
    el('review').onclick = () => { proof(selected()[0]); step(2); };
    el('back').onclick = () => { roster(); step(1); };
    input('printed').oninput = refresh;
    el('single').onclick = () => run(() => publish([current]));
    el('publish').onclick = () => run(() => publish(selected()));
    notice.textContent = '';
    workspace.hidden = false;
    step(0);
  });
}

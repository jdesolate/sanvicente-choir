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

function picture(parent, image, award) {
  const img = add(parent, 'img');
  img.alt = titles[award - 1];
  img.style.cssText = 'display:block;width:100%;max-width:850px;margin:12px auto';
  img.src = image;
}

async function manage(panel, db) {
  const members = await query(db.from('profiles').select('id,full_name,joined_choir_date,voice_part')
    .in('status', ['active', 'associate']).order('full_name'));
  panel.replaceChildren();
  add(panel, 'p', 'Choose the original 2026 PDF on this device. Only reviewed, personalized images are uploaded when you publish.');
  const file = add(panel, 'input');
  file.type = 'file';
  file.accept = 'application/pdf';
  file.style.maxWidth = '100%';
  const select = add(panel, 'select');
  select.setAttribute('aria-label', 'Award');
  select.style.cssText = 'max-width:100%;padding:8px';
  titles.forEach((title, i) => select.add(new Option(title, String(i + 1))));
  const review = document.createElement('div');
  file.onchange = select.onchange = () => review.replaceChildren();

  button(panel, 'Review recipients', async () => {
    review.replaceChildren();
    const award = Number(select.value);
    const source = file.files[0];
    const design = await template(source, award);
    const issued = await query(db.from(table).select('member_id,award,published'));
    if (source !== file.files[0] || award !== Number(select.value)) return;
    const matches = members.filter(m => design.name && m.full_name.toLowerCase() === design.name.toLowerCase());
    add(review, 'p', award >= 6 ? 'Suggested by joining date as of December 27, 2026. Check dates and names before publishing.'
      : award === 5 ? 'Select Faithful Presence recipients manually.' : 'Printed recipient — ' + (design.name || 'Check the PDF'));
    const list = add(review, 'div');
    list.style.cssText = 'max-height:260px;overflow:auto;margin:12px 0';
    const entries = [];
    for (const m of members) {
      const existing = issued.find(row => row.member_id === m.id && (row.award === award || (award >= 6 && row.award >= 6)));
      const label = add(list, 'label');
      label.style.cssText = 'display:block;padding:6px';
      const box = add(label, 'input');
      box.type = 'checkbox';
      box.disabled = Boolean(existing?.published);
      box.checked = !existing && (milestone(m.joined_choir_date) === award || (matches.length === 1 && matches[0] === m));
      label.append(' ' + m.full_name + ' · ' + (m.voice_part || '—') + (award >= 6 ? ' · ' + (m.joined_choir_date || 'No date') : '') + (existing?.published ? ' · Already issued' : existing ? ' · Hidden' : ''));
      entries.push({ box, m, existing });
    }
    const previews = document.createElement('div');
    list.onchange = () => previews.replaceChildren();
    button(review, 'Preview selected', () => {
      previews.replaceChildren();
      const selected = entries.filter(entry => entry.box.checked && !entry.box.disabled);
      if (!selected.length) return add(previews, 'p', 'Choose at least one recipient.');
      for (const { m, box, existing } of selected) {
        const input = add(previews, 'input');
        input.value = m.full_name;
        input.setAttribute('aria-label', 'Certificate name for ' + m.full_name);
        input.style.cssText = 'width:100%;padding:8px;margin-top:16px';
        const frame = add(previews, 'div');
        const refresh = () => {
          frame.replaceChildren();
          if (input.value.trim()) picture(frame, design.personalize(input.value.trim()), award);
        };
        input.oninput = refresh;
        refresh();
        const publish = button(previews, 'Publish to ' + m.full_name, async () => {
          const image = frame.querySelector('img')?.src;
          if (!image) throw new Error('Enter a certificate name.');
          const prompt = existing ? 'Replace hidden ' + titles[existing.award - 1] + ' and publish ' : 'Publish ';
          if (!confirm(prompt + titles[award - 1] + ' to ' + m.full_name + '?')) return;
          const values = { award, image, published: true };
          const request = existing
            ? db.from(table).update(values).eq('member_id', m.id).eq('award', existing.award).eq('published', false)
            : db.from(table).insert({ member_id: m.id, ...values });
          const row = await query(request.select('member_id,award,published').single());
          box.checked = false;
          box.disabled = true;
          input.disabled = true;
          publish.replaceWith('Published to ' + m.full_name);
          showIssued(row);
        });
        publish.className = 'btn btn-gold';
      }
    });
    review.append(previews);
  });
  panel.append(review);
  add(panel, 'h4', 'Issued certificates');
  const lines = new Map();
  function showIssued(row) {
    const key = row.member_id + ':' + Math.min(row.award, 6);
    lines.get(key)?.remove();
    const name = members.find(m => m.id === row.member_id)?.full_name || 'Inactive member';
    const line = add(panel, 'div', name + ' · ' + titles[row.award - 1] + ' ');
    lines.set(key, line);
    button(line, row.published ? 'Hide' : 'Republish', async () => {
      if (!confirm('Change visibility for ' + name + '?')) return;
      await query(db.from(table).update({ published: !row.published }).eq('member_id', row.member_id).eq('award', row.award).select('award').single());
      location.reload();
    });
  }
  const issued = await query(db.from(table).select('member_id,award,published'));
  issued.forEach(showIssued);
}

export async function initCertificates(db, profile) {
  const root = document.getElementById('certificates');
  const admin = ['admin', 'super_admin'].includes(profile.role);
  try {
    const rows = await query(db.from(table).select('award').eq('member_id', profile.id).eq('published', true).order('award'));
    if (!rows.length && !admin) return;
    root.hidden = false;
    add(root, 'h3', 'My Certificates · 2026');
    for (const { award } of rows) {
      const line = add(root, 'div');
      const preview = add(root, 'div');
      button(line, titles[award - 1], async () => {
        if (preview.childElementCount) return preview.replaceChildren();
        const { image } = await query(db.from(table).select('image').eq('member_id', profile.id).eq('award', award).eq('published', true).single());
        picture(preview, image, award);
        button(preview, 'Download PDF', () => download(image, award)).className = 'btn btn-gold';
      });
    }
    if (admin) {
      const panel = document.createElement('div');
      panel.style.cssText = 'display:grid;grid-template-columns:minmax(0,1fr);gap:12px;margin-top:16px';
      button(root, 'Manage 2026 certificates', () => panel.childElementCount ? panel.replaceChildren() : manage(panel, db));
      root.append(panel);
    }
  } catch (error) {
    if (admin) {
      root.hidden = false;
      add(root, 'p', error.message);
    }
  }
}

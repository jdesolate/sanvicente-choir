export async function fetchPages(query) {
  const data = [];
  while (true) {
    const page = await query().range(data.length, data.length + 499);
    if (page.error) return page;
    if (!page.data.length) return { data };
    data.push(...page.data);
  }
}

export function counts(records) {
  let present = 0, excused = 0;
  for (const r of records) {
    if (r.status === 'present') present++;
    if (r.status === 'excused') excused++;
  }
  const total = records.length;
  return { present, excused, absent: total - present - excused, total, rate: total ? present / total * 100 : 0 };
}

export function summarize(profiles, records) {
  // Approved excuses can precede the first roll call.
  const closed = new Set(records.filter(r => r.status !== 'excused').map(r => r.event_id));
  const events = new Map();
  for (const r of records) {
    if (!closed.has(r.event_id)) continue;
    if (!events.has(r.event_id)) events.set(r.event_id, { ...r.events, marks: new Map() });
    events.get(r.event_id).marks.set(r.member_id, r.status);
  }
  const ordered = [...events.values()].sort((a, b) => a.event_date.localeCompare(b.event_date));
  const members = profiles.map(profile => {
    const entries = [], missing = [];
    for (const event of ordered) {
      if (profile.joined_choir_date && event.event_date < profile.joined_choir_date) continue;
      const status = event.marks.get(profile.id);
      const entry = { date: event.event_date, title: event.title, category: event.event_category || 'service', type: event.event_type, status };
      if (status) entries.push(entry);
      else if (entry.category !== 'meeting' || ['secretary','officer','treasurer','admin'].includes(profile.role)) missing.push(entry);
    }
    const byCategory = {};
    for (const category of ['service','practice','meeting','assembly','activity']) {
      const c = counts(entries.filter(e => e.category === category));
      byCategory[category] = { p: c.present, a: c.absent, e: c.excused, rate: c.rate };
    }
    return { ...profile, ...counts(entries), entries, missing, byCategory,
      serviceRate: byCategory.service.rate, practiceRate: byCategory.practice.rate };
  });
  return { members, eventCount: events.size };
}

export function tableRows(rows, category, type, column, ascending) {
  const data = rows.map(m => ({
    ...m, ...counts(m.entries.filter(e => (!category || e.category === category) && (!type || e.type === type)))
  }));
  return data.sort((a, b) => {
    const diff = column === 'name' ? a.full_name.localeCompare(b.full_name) : a[column] - b[column];
    return (ascending ? diff : -diff) || b.present - a.present || a.full_name.localeCompare(b.full_name);
  });
}

export function awardBoard(rows, kind) {
  const matches = e => kind === 'overall' || (kind === 'practice'
    ? e.category === 'practice' : e.type === 'special' || e.category === 'activity');
  const candidates = rows.map(m => {
    const entries = m.entries.filter(matches);
    return { ...m, entries, missing: m.missing.filter(matches), ...counts(entries) };
  }).filter(m => m.present > 0);
  const score = m => kind === 'practice' ? m.rate : m.present;
  candidates.sort((a, b) => score(b) - score(a) || b.present - a.present || a.full_name.localeCompare(b.full_name));
  let rank = 0;
  candidates.forEach((m, i) => {
    if (!i || score(m) !== score(candidates[i - 1])) rank = i + 1;
    m.rank = rank;
  });
  return candidates;
}

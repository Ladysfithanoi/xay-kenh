// =====================================================================
//  ENGINE — tính chỉ tiêu, XP, chuỗi lửa, chặng, xếp hạng, hũ thưởng
//  Hàm thuần: cùng dữ liệu → cùng kết quả (dùng cho cả demo lẫn Supabase)
// =====================================================================
export const TZ_MS = 7 * 3600 * 1000;
export const localDate = (iso) => new Date(new Date(iso).getTime() + TZ_MS).toISOString().slice(0, 10);
export const localHM = (iso) => new Date(new Date(iso).getTime() + TZ_MS).toISOString().slice(11, 16);
export const addDays = (d, n) => { const t = new Date(d + "T00:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
export const dateRange = (a, b) => { const out = []; for (let d = a; d <= b; d = addDays(d, 1)) out.push(d); return out; };
export const realToday = () => localDate(new Date().toISOString());

export function sortStages(stages) {
  return [...stages].sort((a, b) => (a.start_date < b.start_date ? -1 : a.start_date > b.start_date ? 1 : (a.ord || 0) - (b.ord || 0)));
}
export function stageFor(stages, date) {
  return sortStages(stages).find((s) => date >= s.start_date && date <= s.end_date) || null;
}
export function targetFor(member, stages, config, date) {
  if (member?.target_override) return Number(member.target_override);
  const s = stageFor(stages, date);
  return Number(s?.daily_target ?? config.program.default_daily_target ?? 6);
}
// Chế độ "theo từng kênh": mỗi tài khoản kênh phải đủ N video/ngày
export const perChannel = (config) => (config.program.target_mode || "total") === "per_channel";
export function channelSlots(member, channels, config) {
  const mine = channels.filter((c) => c.user_id === member.id);
  return { mine, slots: Math.max(mine.length, Number(config.program.channels_required || 0)) };
}
export function shootTargetFor(stages, config, date) {
  const s = stageFor(stages, date);
  return Number(s?.shoot_target ?? config.program.default_shoot_target ?? 0);
}
export function windowsFor(member, config) {
  return member?.windows_override?.length ? member.windows_override : config.windows || [];
}
export function inWindows(hm, windows) {
  return !windows.length || windows.some((w) => hm >= w.from && hm <= w.to);
}
export function trustedViews(post, config) {
  if (post.status !== "verified") return 0;
  return post.views_verified || !config.verification?.views_need_approval ? Number(post.views || 0) : 0;
}
export function milestoneXp(views, config) {
  let xp = 0;
  for (const m of config.xp.view_milestones || []) if (views >= m.views) xp = Math.max(xp, Number(m.xp));
  return xp;
}
export function rankOf(xp, config) {
  const ranks = [...(config.ranks || [])].sort((a, b) => a.xp - b.xp);
  let cur = ranks[0] || { name: "—", xp: 0, icon: "" }, next = null;
  for (let i = 0; i < ranks.length; i++) {
    if (xp >= ranks[i].xp) { cur = ranks[i]; next = ranks[i + 1] || null; }
  }
  const span = next ? next.xp - cur.xp : 1;
  return { ...cur, next, progress: next ? Math.min(1, (xp - cur.xp) / span) : 1, index: ranks.indexOf(cur) };
}

const pct = (a, b) => (b > 0 ? Math.round((a / b) * 1000) / 10 : 100);

export function compute({ config, stages, members, posts, meetings, attendance, today, channels = [], productions = [] }) {
  const needShoot = config.program.require_shoot !== false;
  const shotIdx = {};
  for (const p of productions) if (p.status === "counted") { const k = p.user_id + "|" + p.date; shotIdx[k] = (shotIdx[k] || 0) + 1; }
  const PC = perChannel(config);
  const P = config.program;
  const X = config.xp;
  const M = config.meetings;
  const S = sortStages(stages);
  const allDays = dateRange(P.start_date, P.end_date);
  const elapsed = allDays.filter((d) => d <= today);
  const programStarted = today >= P.start_date;
  const programEnded = today > P.end_date;
  const players = members.filter((m) => m.role === "member" && m.active !== false);

  const heldMeetings = meetings.filter((m) => m.date >= P.start_date && m.date <= P.end_date && m.date <= today)
    .sort((a, b) => (a.opened_at < b.opened_at ? -1 : 1));
  const attIdx = {};
  for (const a of attendance) (attIdx[a.meeting_id] ||= {})[a.user_id] = a;

  const postsByUser = {};
  for (const p of posts) (postsByUser[p.user_id] ||= []).push(p);

  const results = players.map((member) => {
    const myPosts = (postsByUser[member.id] || []).filter((p) => p.program_date >= P.start_date && p.program_date <= P.end_date);
    const { mine: myChans, slots } = channelSlots(member, channels, config);
    const days = {};
    for (const d of elapsed) {
      const per = targetFor(member, S, config, d);
      const shootTarget = shootTargetFor(S, config, d);
      days[d] = { date: d, per, target: PC ? per * slots : per, shot: shotIdx[member.id + "|" + d] || 0, shootTarget, verified: 0, counted: 0, byChannel: {}, ontime: 0, pending: 0, flagged: 0, rejected: 0, removed: 0, xp: 0, postXp: 0, full: false, streak: 0 };
    }

    let viewsXp = 0, topVideo = null, totalViews = 0;
    for (const p of myPosts) {
      const day = days[p.program_date];
      if (!day) continue;
      day[p.status] = (day[p.status] || 0) + 1;
      if (p.status === "verified" && p.channel_id) day.byChannel[p.channel_id] = (day.byChannel[p.channel_id] || 0) + 1;
      if (p.status === "verified") {
        if (p.on_time !== false) day.ontime++;
        const px = p.on_time === false ? X.post_late : X.post_ontime;
        day.postXp += Number(px);
        const v = trustedViews(p, config);
        totalViews += v;
        const mx = milestoneXp(v, config);
        viewsXp += mx;
        day.viewsXp = (day.viewsXp || 0) + mx;
        day.views = (day.views || 0) + v;
        if (!topVideo || v > topVideo.views) topVideo = { id: p.id, url: p.url, title: p.title, views: v, platform: p.platform };
      }
    }

    // Ngày trọn vẹn + chuỗi lửa
    let run = 0, maxStreak = 0, fullDays = 0;
    for (const d of elapsed) {
      const day = days[d];
      day.counted = PC ? myChans.reduce((t, c) => t + Math.min(day.byChannel[c.id] || 0, day.per), 0) : day.verified;
      day.postFull = day.counted >= day.target && day.target > 0;
      day.shootFull = !needShoot || day.shot >= day.shootTarget;
      day.full = day.postFull && day.shootFull;
      day.xp = day.postXp + (day.viewsXp || 0) + day.shot * Number(X.shoot_video || 0);
      if (day.full) {
        run++; fullDays++;
        day.streak = run;
        day.xp += Number(X.full_day) + Math.min(run * Number(X.streak_per_day), Number(X.streak_cap));
        maxStreak = Math.max(maxStreak, run);
      } else if (d !== today) {
        run = 0;
      } else {
        day.streak = run; // hôm nay chưa xong: chưa mất chuỗi
      }
    }
    const streak = run;
    const todayDone = days[today]?.full || false;

    // Họp
    let meetingXp = 0, attended = 0, lateCount = 0;
    const meetingLog = heldMeetings.map((m) => {
      const a = attIdx[m.id]?.[member.id];
      let state = "absent";
      if (a) {
        attended++;
        const late = new Date(a.at).getTime() > new Date(m.opened_at).getTime() + M.late_minutes * 60000;
        state = late ? "late" : "ontime";
        if (late) lateCount++;
        const mx = late ? Number(X.meeting_late) : Number(X.meeting);
        meetingXp += mx;
        if (days[m.date]) days[m.date].xp += mx;
      }
      return { meeting: m, att: a || null, state };
    });

    // Chặng
    let tickets = 0, stageXp = 0;
    const stageResults = S.map((s) => {
      const range = dateRange(s.start_date, s.end_date).filter((d) => d >= P.start_date && d <= P.end_date);
      const status = today < s.start_date ? "upcoming" : today > s.end_date ? "ended" : "active";
      const inRange = range.filter((d) => d <= today && days[d]);
      const counted = status === "ended" ? range : inRange.filter((d) => d < today || days[d].full);
      const full = inRange.filter((d) => days[d].full).length;
      const verified = inRange.reduce((t, d) => t + days[d].verified, 0);
      const ontime = inRange.reduce((t, d) => t + days[d].ontime, 0);
      let r2 = 0, ms = 0;
      for (const d of range) { if (days[d]?.full) { r2++; ms = Math.max(ms, r2); } else if (d !== today) r2 = 0; }
      const sm = heldMeetings.filter((m) => m.date >= s.start_date && m.date <= s.end_date);
      const sAtt = sm.filter((m) => attIdx[m.id]?.[member.id]).length;
      const views = myPosts.filter((p) => p.program_date >= s.start_date && p.program_date <= s.end_date).reduce((t, p) => t + trustedViews(p, config), 0);
      const xp = inRange.reduce((t, d) => t + days[d].xp, 0);
      const values = {
        full_day_pct: status === "upcoming" ? 0 : pct(full, counted.length),
        meeting_pct: status === "upcoming" ? 0 : pct(sAtt, sm.length),
        ontime_pct: pct(ontime, verified),
        posts_total: verified,
        views_total: views,
        max_streak: ms,
        xp,
        shoot_total: inRange.reduce((t, d) => t + days[d].shot, 0),
      };
      const goals = (s.goals || []).map((g) => ({ ...g, current: values[g.metric] ?? 0, ok: (values[g.metric] ?? 0) >= Number(g.value) }));
      const allOk = goals.every((g) => g.ok);
      const result = status === "ended" ? (allOk ? "passed" : "failed") : status === "active" ? (allOk ? "on_track" : "behind") : "upcoming";
      if (result === "passed") { tickets++; stageXp += Number(X.stage_pass); }
      return { stage: s, status, result, goals, values, days: range.length, daysDone: inRange.length, meetingsHeld: sm.length, meetingsAttended: sAtt };
    });

    const dayXp = elapsed.reduce((t, d) => t + days[d].xp, 0);
    const xp = dayXp + stageXp; // dayXp đã gồm XP họp + XP mốc view
    const verifiedTotal = myPosts.filter((p) => p.status === "verified").length;
    return {
      member, days, posts: myPosts, xp, channels: myChans, slots,
      shotTotal: elapsed.reduce((t, d) => t + days[d].shot, 0),
      xpBreakdown: {
        shoot: elapsed.reduce((t, d) => t + days[d].shot * Number(X.shoot_video || 0), 0),
        posts: elapsed.reduce((t, d) => t + days[d].postXp, 0),
        fullDays: elapsed.reduce((t, d) => t + (days[d].full ? Number(X.full_day) : 0), 0),
        streak: elapsed.reduce((t, d) => t + (days[d].full ? Math.min(days[d].streak * Number(X.streak_per_day), Number(X.streak_cap)) : 0), 0),
        meetings: meetingXp, views: viewsXp, stages: stageXp,
      },
      rank: rankOf(xp, config), streak, maxStreak, fullDays, todayDone, tickets,
      verifiedTotal, pendingTotal: myPosts.filter((p) => p.status === "pending").length,
      flaggedTotal: myPosts.filter((p) => p.status === "flagged").length,
      totalViews, topVideo, attended, lateCount, meetingsHeld: heldMeetings.length,
      meetingPct: pct(attended, heldMeetings.length), meetingLog, stages: stageResults,
      today: days[today] || null,
    };
  });

  results.sort((a, b) => b.xp - a.xp || b.verifiedTotal - a.verifiedTotal || a.member.full_name.localeCompare(b.member.full_name));
  let pos = 0, prev = null;
  results.forEach((r, i) => { if (r.xp !== prev) { pos = i + 1; prev = r.xp; } r.position = pos; });

  const curStage = stageFor(S, today);
  const team = {
    today: results.reduce((t, r) => ({ verified: t.verified + (r.today?.counted || 0), target: t.target + (r.today?.target || 0), pending: t.pending + (r.today?.pending || 0), shot: t.shot + Math.min(r.today?.shot || 0, r.today?.shootTarget || 0), shootTarget: t.shootTarget + (r.today?.shootTarget || 0) }), { verified: 0, target: 0, pending: 0, shot: 0, shootTarget: 0 }),
    totalVerified: results.reduce((t, r) => t + r.verifiedTotal, 0),
    totalViews: results.reduce((t, r) => t + r.totalViews, 0),
    daysTotal: allDays.length,
    dayIndex: programStarted ? Math.min(elapsed.length, allDays.length) : 0,
    daysLeft: programEnded ? 0 : programStarted ? allDays.length - elapsed.length : allDays.length,
    started: programStarted, ended: programEnded, curStage,
    byDay: elapsed.map((d) => ({ date: d, verified: results.reduce((t, r) => t + (r.days[d]?.counted || 0), 0), target: results.reduce((t, r) => t + (r.days[d]?.target || 0), 0), full: results.filter((r) => r.days[d]?.full).length })),
  };

  return { results, team, pot: computePot(config, results, S, today), stages: S, today };
}

export function computePot(config, results, stages, today) {
  const pot = config.pot;
  const payers = results.filter((r) => !pot.count_only_paid || r.member.contribution_paid);
  const total = Number(pot.contribution || 0) * payers.length;
  const allEnded = stages.length > 0 && stages.every((s) => today > s.end_date);
  const projected = !allEnded;

  const xpLevels = [...new Set(payers.filter((r) => r.xp > 0).map((r) => r.xp))].sort((a, b) => b - a);
  const best = (fn) => { const m = Math.max(0, ...payers.map(fn)); return m > 0 ? payers.filter((r) => fn(r) === m) : []; };
  const winnersFor = (a) => {
    switch (a.criterion) {
      case "rank": { const lv = xpLevels[(Number(a.rank) || 1) - 1]; return lv == null ? [] : payers.filter((r) => r.xp === lv); }
      case "all_stages": return payers.filter((r) => r.stages.length && r.stages.every((s) => s.result === "passed" || (projected && (s.result === "on_track" || s.result === "upcoming"))));
      case "max_streak": return best((r) => r.maxStreak);
      case "top_video_views": return best((r) => r.topVideo?.views || 0);
      case "views_total": return best((r) => r.totalViews);
      case "meetings": return best((r) => r.attended);
      case "shoot_total": return best((r) => r.shotTotal);
      default: return [];
    }
  };

  const byMember = {};
  const give = (rs, amount) => { if (!rs.length) return false; const each = amount / rs.length; rs.forEach((r) => (byMember[r.member.id] = (byMember[r.member.id] || 0) + each)); return true; };
  let leftover = 0;
  const awards = (pot.awards || []).map((a) => {
    const amount = (total * Number(a.pct || 0)) / 100;
    const winners = winnersFor(a);
    if (!give(winners, amount)) leftover += amount;
    return { ...a, amount, winners: winners.map((r) => r.member.id), each: winners.length ? amount / winners.length : 0 };
  });
  const sumPct = (pot.awards || []).reduce((t, a) => t + Number(a.pct || 0), 0);
  leftover += total * Math.max(0, 100 - sumPct) / 100;
  let fallbackWinners = [];
  if (leftover > 0.5) {
    fallbackWinners = winnersFor({ criterion: pot.fallback || "all_stages", rank: 1 });
    if (!fallbackWinners.length) fallbackWinners = winnersFor({ criterion: "rank", rank: 1 });
    give(fallbackWinners, leftover);
  }
  return { total, payers: payers.length, awards, leftover, fallbackWinners: fallbackWinners.map((r) => r.member.id), byMember, projected, sumPct };
}

const sum = xs => xs.reduce((a,b)=>a+b,0);
const mean = xs => xs.length ? +(sum(xs)/xs.length).toFixed(3) : null;
const quantile = (xs,q) => xs.length ? xs.toSorted((a,b)=>a-b)[Math.ceil(xs.length*q)-1] : null;
const pct = (n,d) => d ? +(100*n/d).toFixed(2) : null;
const count = (xs, fn) => xs.filter(fn).length;

// Every game contributes once per requested deadline, including games that
// ended before it. Never count the same game twice in a win-rate denominator.
export function summarize(games) {
  const groups = new Map();
  for (const g of games) for (const limit of g.limits) {
    const key = [g.set, g.radius, g.lineup.length, limit].join('/');
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(g);
  }
  return Array.from(groups, ([key, matches])=>{
    const [set, r, n, l] = key.split('/'), limit = +l;
    const results = matches.map(g=>g.results[limit]);
    const outcomes = {};
    for (const reason of ['cities-controlled','demon-king','turn-limit']) {
      const amount = count(results,x=>x.reason===reason);
      outcomes[reason] = {count:amount, pct:pct(amount,matches.length)};
    }
    const turns = results.filter(x=>x.winnerId).map(x=>x.turn);
    const finals = matches.map((g,i)=>g.rounds[results[i].turn-1]);
    const saves = finals.map(row=>row.cutoffBytes ?? row.bytes);
    const times = matches.flatMap(g=>g.rounds.slice(0,limit).map(row=>row.ms));
    const countries = matches.flatMap(g=>Object.entries(g.seats).map(([id,k],i)=>{
      const hits = g.attacks.filter(e=>e.id===id && e.turn<=limit);
      const damage = sum(hits.map(e=>e.damage));
      const win = g.results[limit].winnerId===id;
      return {
        policy:k.policy, win, reason:g.results[limit].reason, hits:hits.length, damage,
        share:g.total ? damage/g.total : 0, out:k.out && k.out<=limit ? k.out : null,
        engineering:k.techTurns.engineering<=limit ? k.techTurns.engineering : null,
        // End-of-round income excludes the final, unsettled round.
        rows:g.rounds.slice(0,limit).filter(row=>row.settled && row.turn<limit)
          .map(row=>row.countries[i]).filter(c=>c.cities),
      };
    }));
    const policies = {};
    for (const policy of new Set(countries.map(x=>x.policy))) {
      const seats = countries.filter(c=>c.policy===policy);
      const outs = seats.map(c=>c.out).filter(Boolean);
      const engineering = seats.map(c=>c.engineering).filter(t=>t && t<limit);
      const live = seats.flatMap(c=>c.rows);
      const wins = seats.filter(c=>c.win);
      policies[policy] = {
        entries:seats.length, wins:wins.length, winPct:pct(wins.length,seats.length),
        cityWins:count(wins,c=>c.reason==='cities-controlled'), demonWins:count(wins,c=>c.reason==='demon-king'),
        eliminated:outs.length, meanOut:mean(outs), engineering:engineering.length, meanEngineering:mean(engineering),
        meanDamage:mean(seats.map(c=>c.damage)), meanHits:mean(seats.map(c=>c.hits)),
        demonWinSharePct:mean(wins.filter(c=>c.reason==='demon-king').map(c=>100*c.share)),
        settledCountryTurns:live.length,
        means:Object.fromEntries(Object.keys(live[0]??{}).map(k=>[k,mean(live.map(c=>c[k]))])),
      };
    }
    return {set, radius:+r, nations:+n, limit, games:matches.length, outcomes,
      meanVictoryTurn:mean(turns), siegeStarted:count(matches,g=>g.attacks[0]?.turn<=limit),
      meanSurvivors:mean(finals.map(row=>count(row.countries,c=>c.cities))),
      meanJson:mean(saves.map(b=>b.json)), meanStored:mean(saves.map(b=>b.stored)),
      rounds:times.length, meanMs:mean(times), p95Ms:quantile(times,0.95), policies};
  });
}

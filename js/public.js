(function () {
  "use strict";
  const E = window.BoundaryEngine;
  let state = E.emptyState();
  const $ = (id) => document.getElementById(id);
  const esc = (value) => String(value == null ? "" : value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));

  function teamName(id) { const team = E.teamById(state, id); return team ? team.name : "—"; }
  function playerName(id) { const player = E.playerById(state, id); return player ? player.name : "—"; }
  function rate(runs, balls) { return balls ? (runs / (balls / 6)).toFixed(2) : "0.00"; }
  function matchTitle(match) { return `${teamName(match.teamAId)} vs ${teamName(match.teamBId)}`; }

  function setMode(info) {
    const label = info.mode === "firebase" ? "Firebase Live" : info.mode === "local" ? "Local Demo" : "Firebase error";
    $("mode").textContent = info.detail ? `${label} — ${info.detail}` : label;
    $("mode").classList.toggle("mode-error", info.mode === "firebase-error");
  }

  function deliveryLabel(delivery) {
    if (delivery.wicket) return "W";
    if (delivery.extraType === "wide") return `${delivery.extraRuns}Wd`;
    if (delivery.extraType === "noBall") return `${delivery.totalRuns}Nb`;
    if (delivery.extraType === "bye") return `${delivery.extraRuns}B`;
    if (delivery.extraType === "legBye") return `${delivery.extraRuns}Lb`;
    return String(delivery.batRuns);
  }

  function inningsSummary(innings) {
    return `${teamName(innings.battingTeamId)} ${innings.runs}/${innings.wickets} (${E.oversText(innings.legalBalls)})`;
  }

  function renderLive(match) {
    const innings = match.innings[match.currentInnings] || match.innings[match.innings.length - 1];
    $("liveStatus").textContent = match.status === "live" ? "LIVE" : match.status === "inningsBreak" ? "Innings break" : match.status;
    $("matchTitle").textContent = matchTitle(match);
    $("score").textContent = innings ? `${innings.runs}/${innings.wickets}` : "—";
    $("overs").textContent = innings ? `${teamName(innings.battingTeamId)} · ${E.oversText(innings.legalBalls)} / ${innings.maxOvers} overs` : "";
    $("striker").textContent = innings ? playerName(innings.strikerId) : "—";
    $("nonStriker").textContent = innings ? playerName(innings.nonStrikerId) : "—";
    $("bowler").textContent = innings ? playerName(innings.bowlerId) : "—";
    let rates = innings ? `CRR ${rate(innings.runs, innings.legalBalls)}` : "—";
    if (match.currentInnings === 1 && innings) {
      const target = match.innings[0].runs + 1;
      const remainingBalls = Math.max(0, innings.maxOvers * 6 - innings.legalBalls);
      const need = Math.max(0, target - innings.runs);
      const rrr = remainingBalls ? (need / (remainingBalls / 6)).toFixed(2) : "—";
      rates += ` · Need ${need} from ${remainingBalls} · RRR ${rrr}`;
    }
    $("rates").textContent = rates;
    const winner = teamName(match.toss.winnerId);
    $("toss").textContent = `${winner} won the toss and chose to ${match.toss.decision}.`;
    const recent = innings ? innings.deliveries.slice(-18) : [];
    $("recentDeliveries").innerHTML = recent.length ? recent.map((delivery) => `<span class="delivery ${delivery.wicket ? "wicket" : delivery.batRuns >= 4 ? "boundary" : ""}" title="${esc(delivery.over)}">${esc(deliveryLabel(delivery))}</span>`).join("") : '<span class="muted">No deliveries yet.</span>';
  }

  function batterRows(innings) {
    const team = E.teamById(state, innings.battingTeamId);
    return team.players.map((player) => {
      const row = innings.batters[player.id];
      if (!row) return "";
      const marker = player.id === innings.strikerId && !innings.completed ? " *" : "";
      const sr = row.balls ? (row.runs * 100 / row.balls).toFixed(1) : "0.0";
      return `<tr><td>${esc(player.name)}${marker}</td><td>${esc(row.dismissal)}</td><td>${row.runs}</td><td>${row.balls}</td><td>${row.fours}</td><td>${row.sixes}</td><td>${sr}</td></tr>`;
    }).join("");
  }

  function bowlerRows(innings) {
    return Object.values(innings.bowlers).map((row) => `<tr><td>${esc(playerName(row.playerId))}</td><td>${E.oversText(row.balls)}</td><td>${row.runs}</td><td>${row.wickets}</td><td>${row.wides}</td><td>${row.noBalls}</td><td>${rate(row.runs, row.balls)}</td></tr>`).join("");
  }

  function renderScorecards(match) {
    $("scorecards").innerHTML = match.innings.map((innings, index) => {
      const extras = Object.values(innings.extras).reduce((sum, value) => sum + value, 0);
      const fow = innings.fallOfWickets.length ? innings.fallOfWickets.map((item) => `${item.wicket}-${item.score} (${playerName(item.playerId)}, ${item.over})`).join(", ") : "None";
      return `<article class="innings-card"><h3>${index + 1}. ${esc(inningsSummary(innings))}</h3>
        <div class="table-wrap"><table><thead><tr><th>Batter</th><th>Dismissal</th><th>R</th><th>B</th><th>4</th><th>6</th><th>SR</th></tr></thead><tbody>${batterRows(innings)}</tbody></table></div>
        <p class="muted">Extras: ${extras} (Wd ${innings.extras.wides}, Nb ${innings.extras.noBalls}, B ${innings.extras.byes}, Lb ${innings.extras.legByes})</p>
        <div class="table-wrap"><table><thead><tr><th>Bowler</th><th>O</th><th>R</th><th>W</th><th>Wd</th><th>Nb</th><th>Econ</th></tr></thead><tbody>${bowlerRows(innings)}</tbody></table></div>
        <p class="muted"><b>Fall of wickets:</b> ${esc(fow)}</p></article>`;
    }).join("");
  }

  function renderSchedule() {
    const fixtures = state.competition.schedule.slice().sort((a, b) => a.order - b.order);
    $("schedule").innerHTML = fixtures.map((fixture) => {
      const match = fixture.matchId && state.matches[fixture.matchId];
      const result = match && match.result ? match.result.text : fixture.status;
      return `<div class="schedule-item"><div><b>${fixture.type === "final" ? "Final" : `Match ${fixture.order}`}</b><br>${esc(teamName(fixture.teamAId))} vs ${esc(teamName(fixture.teamBId))}</div><span class="status-${esc(fixture.status)}">${esc(result)}</span></div>`;
    }).join("");
  }

  function renderStandings() {
    if (state.competition.format !== 4) {
      $("standings").innerHTML = '<p class="muted">Points and NRR apply to four-team tournaments.</p>';
      return;
    }
    const rows = E.matchPointsAndNrr(state);
    $("standings").innerHTML = `<div class="table-wrap"><table><thead><tr><th>Team</th><th>P</th><th>W</th><th>L</th><th>Pts</th><th>NRR</th></tr></thead><tbody>${rows.map((row, index) => `<tr class="${index < 2 && row.played === 3 ? "qualified" : ""}"><td>${esc(teamName(row.teamId))}</td><td>${row.played}</td><td>${row.won}</td><td>${row.lost}</td><td>${row.points}</td><td>${row.nrr >= 0 ? "+" : ""}${row.nrr.toFixed(3)}</td></tr>`).join("")}</tbody></table></div>`;
  }

  function renderPlayers() {
    const rows = E.playerStatistics(state).filter((item) => item.matches || item.runs || item.wickets).sort((a, b) => (b.runs + b.wickets * 20) - (a.runs + a.wickets * 20));
    $("players").innerHTML = rows.length ? `<div class="table-wrap"><table><thead><tr><th>Player</th><th>M</th><th>Runs</th><th>HS</th><th>Avg</th><th>SR</th><th>Wkts</th><th>Econ</th><th>POTM</th></tr></thead><tbody>${rows.map((row) => `<tr><td>${esc(row.name)}</td><td>${row.matches}</td><td>${row.runs}</td><td>${row.highest}</td><td>${row.battingAverage}</td><td>${row.strikeRate}</td><td>${row.wickets}</td><td>${row.economy}</td><td>${row.playerOfMatch}</td></tr>`).join("")}</tbody></table></div>` : '<p class="muted">Player records appear after a match is completed.</p>';
  }

  function latestRelevantMatch() {
    if (state.activeMatchId) return state.matches[state.activeMatchId];
    const matches = Object.values(state.matches || {});
    return matches.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))[0] || null;
  }

  function render(nextState) {
    state = nextState || E.emptyState();
    const hasCompetition = Boolean(state.competition);
    $("emptyState").classList.toggle("hidden", hasCompetition);
    $("publicArea").classList.toggle("hidden", !hasCompetition);
    if (!hasCompetition) return;
    $("competitionHeading").textContent = `${state.competition.name} · ${state.competition.startDate}`;
    const match = latestRelevantMatch();
    if (match) { renderLive(match); renderScorecards(match); }
    else {
      $("liveStatus").textContent = "Scheduled";
      $("matchTitle").textContent = "Waiting for the first match";
      $("score").textContent = "—";
      $("overs").textContent = "";
      $("scorecards").innerHTML = '<p class="muted">The full scorecard appears when scoring starts.</p>';
    }
    renderSchedule(); renderStandings(); renderPlayers();
  }

  BoundaryStorage.initialize({ onState: render, onMode: setMode });
})();

(function () {
  "use strict";
  const E = window.BoundaryEngine;
  let state = E.emptyState();
  let mode = "connecting";
  let user = null;
  const $ = (id) => document.getElementById(id);
  const esc = (value) => String(value == null ? "" : value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));

  function teamName(id) { const team = E.teamById(state, id); return team ? team.name : "—"; }
  function playerName(id) { const player = E.playerById(state, id); return player ? player.name : "—"; }
  function options(players, selected) { return players.map((player) => `<option value="${player.id}" ${player.id === selected ? "selected" : ""}>${esc(player.name)}</option>`).join(""); }
  function allPlayersForMatch(match) { return [...E.teamById(state, match.teamAId).players, ...E.teamById(state, match.teamBId).players]; }

  function showMessage(text, kind = "notice") {
    $("message").innerHTML = text ? `<div class="notice ${kind}">${esc(text)}</div>` : "";
  }

  function toast(text) {
    $("toast").textContent = text;
    $("toast").classList.remove("hidden");
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => $("toast").classList.add("hidden"), 2600);
  }

  function setMode(info) {
    mode = info.mode;
    const label = mode === "firebase" ? "Firebase Mode" : mode === "local" ? "Local Demo Mode" : "Firebase error";
    $("mode").textContent = info.detail ? `${label} — ${info.detail}` : label;
    $("mode").classList.toggle("mode-error", mode === "firebase-error");
    updateAccess();
  }

  function onAuth(nextUser) {
    user = nextUser;
    $("userLabel").textContent = user ? user.email : "";
    updateAccess();
  }

  function updateAccess() {
    const needsLogin = mode === "firebase" && !user;
    $("loginCard").classList.toggle("hidden", !needsLogin);
    $("signOutBtn").classList.toggle("hidden", !(mode === "firebase" && user));
    $("appArea").classList.toggle("hidden", needsLogin || mode === "firebase-error" || mode === "connecting");
    if (mode === "firebase-error") showMessage("Firebase could not be opened. Correct the configuration or Firestore rules; scoring is disabled to avoid saving to the wrong place.", "error");
  }

  async function persist(nextState, success) {
    try {
      state = nextState;
      await BoundaryStorage.save(state);
      render(state);
      if (success) toast(success);
    } catch (error) {
      showMessage(error.message || String(error), "error");
    }
  }

  function renderTeamEditors() {
    const count = Number($("teamCount").value);
    const existing = Array.from(document.querySelectorAll(".team-editor")).map((editor) => ({
      name: editor.querySelector(".team-name").value,
      players: editor.querySelector(".team-players").value
    }));
    $("teamEditors").innerHTML = Array.from({ length: count }, (_, index) => `<div class="team-editor"><h3>Team ${index + 1}</h3><div class="form-grid"><div><label>Team name</label><input class="team-name" required value="${esc(existing[index] ? existing[index].name : "")}" placeholder="Team ${index + 1}"></div><div><label>Players — one name per line</label><textarea class="team-players" required placeholder="Player 1&#10;Player 2&#10;Player 3">${esc(existing[index] ? existing[index].players : "")}</textarea></div></div></div>`).join("");
  }

  function modal(title, body, onSubmit) {
    $("modalRoot").innerHTML = `<div class="modal"><section class="card"><div class="modal-head"><h2>${esc(title)}</h2><button type="button" class="icon-btn" data-close aria-label="Close">×</button></div><form id="modalForm">${body}<div class="button-row"><button class="btn" type="submit">Save</button><button class="btn secondary" type="button" data-close>Cancel</button></div></form></section></div>`;
    $("modalRoot").querySelectorAll("[data-close]").forEach((button) => button.addEventListener("click", () => { $("modalRoot").innerHTML = ""; }));
    $("modalForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      try {
        const next = await onSubmit(new FormData(event.currentTarget));
        $("modalRoot").innerHTML = "";
        if (next) await persist(next, "Saved");
      } catch (error) { showMessage(error.message || String(error), "error"); }
    });
  }

  function openStartMatch(fixtureId) {
    const fixture = E.fixtureById(state, fixtureId);
    const teamA = E.teamById(state, fixture.teamAId);
    const teamB = E.teamById(state, fixture.teamBId);
    const winnerOptions = [teamA, teamB].map((team) => `<option value="${team.id}">${esc(team.name)}</option>`).join("");
    const body = `<div class="form-grid"><div><label>Toss winner</label><select name="tossWinnerId">${winnerOptions}</select></div><div><label>Decision</label><select name="decision"><option value="bat">Bat</option><option value="bowl">Bowl</option></select></div><div><label>Match date</label><input name="date" type="date" value="${new Date().toISOString().slice(0, 10)}" required></div></div><div id="openingPlayers" class="notice">Choose the toss result first; player lists update automatically.</div>`;
    modal(`Start ${teamA.name} vs ${teamB.name}`, body, (data) => {
      const tossWinnerId = data.get("tossWinnerId");
      const decision = data.get("decision");
      const loserId = tossWinnerId === teamA.id ? teamB.id : teamA.id;
      const battingId = decision === "bat" ? tossWinnerId : loserId;
      const bowlingId = battingId === teamA.id ? teamB.id : teamA.id;
      return E.startMatch(state, { fixtureId, tossWinnerId, decision, date: data.get("date"), strikerId: data.get("strikerId"), nonStrikerId: data.get("nonStrikerId"), bowlerId: data.get("bowlerId") });
    });
    const form = $("modalForm");
    const refresh = () => {
      const data = new FormData(form);
      const tossWinnerId = data.get("tossWinnerId");
      const decision = data.get("decision");
      const loserId = tossWinnerId === teamA.id ? teamB.id : teamA.id;
      const batting = E.teamById(state, decision === "bat" ? tossWinnerId : loserId);
      const bowling = E.teamById(state, batting.id === teamA.id ? teamB.id : teamA.id);
      $("openingPlayers").innerHTML = `<div class="form-grid"><div><label>Opening striker — ${esc(batting.name)}</label><select name="strikerId">${options(batting.players)}</select></div><div><label>Opening non-striker</label><select name="nonStrikerId">${options(batting.players, batting.players[1] && batting.players[1].id)}</select></div><div><label>Opening bowler — ${esc(bowling.name)}</label><select name="bowlerId">${options(bowling.players)}</select></div></div>`;
    };
    form.querySelector('[name="tossWinnerId"]').addEventListener("change", refresh);
    form.querySelector('[name="decision"]').addEventListener("change", refresh);
    refresh();
  }

  function openSecondInnings(match) {
    const first = match.innings[0];
    const batting = E.teamById(state, first.bowlingTeamId);
    const bowling = E.teamById(state, first.battingTeamId);
    modal("Set second-innings players", `<p><b>Target:</b> ${first.runs + 1}</p><div class="form-grid"><div><label>Striker — ${esc(batting.name)}</label><select name="strikerId">${options(batting.players)}</select></div><div><label>Non-striker</label><select name="nonStrikerId">${options(batting.players, batting.players[1] && batting.players[1].id)}</select></div><div><label>Opening bowler — ${esc(bowling.name)}</label><select name="bowlerId">${options(bowling.players)}</select></div></div>`, (data) => E.startSecondInnings(state, { matchId: match.id, strikerId: data.get("strikerId"), nonStrikerId: data.get("nonStrikerId"), bowlerId: data.get("bowlerId") }));
  }

  function renderSchedule() {
    const fixtures = state.competition.schedule.slice().sort((a, b) => a.order - b.order);
    $("schedule").innerHTML = fixtures.map((fixture, index) => {
      const match = fixture.matchId && state.matches[fixture.matchId];
      const result = match && match.result ? match.result.text : fixture.status;
      const canStart = fixture.status === "scheduled" && !state.activeMatchId;
      const reorder = fixture.status === "scheduled" && fixture.type !== "final";
      return `<div class="schedule-item"><div><b>${fixture.type === "final" ? "Final" : `Match ${fixture.order}`}</b><br>${esc(teamName(fixture.teamAId))} vs ${esc(teamName(fixture.teamBId))}<br><small class="status-${esc(fixture.status)}">${esc(result)}</small></div><div class="button-row compact">${reorder ? `<button class="btn secondary move" data-id="${fixture.id}" data-dir="-1" ${index === 0 ? "disabled" : ""}>↑</button><button class="btn secondary move" data-id="${fixture.id}" data-dir="1">↓</button>` : ""}${canStart ? `<button class="btn start" data-id="${fixture.id}">Start</button>` : ""}${match && match.status === "completed" ? `<button class="btn secondary awards" data-id="${match.id}">Awards</button>` : ""}</div></div>`;
    }).join("");
    $("schedule").querySelectorAll(".start").forEach((button) => button.addEventListener("click", () => openStartMatch(button.dataset.id)));
    $("schedule").querySelectorAll(".move").forEach((button) => button.addEventListener("click", () => persist(E.reorderFixture(state, button.dataset.id, Number(button.dataset.dir)), "Schedule reordered")));
    $("schedule").querySelectorAll(".awards").forEach((button) => button.addEventListener("click", () => openAwards(button.dataset.id)));
  }

  function renderStandings() {
    if (state.competition.format !== 4) { $("adminStandings").innerHTML = '<p class="muted">A points table is created for a four-team tournament.</p>'; return; }
    const rows = E.matchPointsAndNrr(state);
    $("adminStandings").innerHTML = `<div class="table-wrap"><table><thead><tr><th>Team</th><th>P</th><th>W</th><th>L</th><th>Pts</th><th>NRR</th></tr></thead><tbody>${rows.map((row) => `<tr><td>${esc(teamName(row.teamId))}</td><td>${row.played}</td><td>${row.won}</td><td>${row.lost}</td><td>${row.points}</td><td>${row.nrr >= 0 ? "+" : ""}${row.nrr.toFixed(3)}</td></tr>`).join("")}</tbody></table></div><button id="mvpBtn" class="btn secondary">Set tournament MVP</button>`;
    $("mvpBtn").addEventListener("click", openMvp);
  }

  function renderMatchSetup(match) {
    if (!match) { $("matchSetup").innerHTML = '<p class="muted">Choose a scheduled match.</p>'; return; }
    if (match.status === "inningsBreak") {
      $("matchSetup").innerHTML = `<p><b>${esc(teamName(match.innings[0].battingTeamId))}</b> scored ${match.innings[0].runs}/${match.innings[0].wickets}.</p><button id="secondInningsBtn" class="btn">Set second innings</button>`;
      $("secondInningsBtn").addEventListener("click", () => openSecondInnings(match));
    } else if (match.status === "live") {
      $("matchSetup").innerHTML = `<p class="status-live">Live: ${esc(teamName(match.teamAId))} vs ${esc(teamName(match.teamBId))}</p>`;
    } else if (match.status === "completed") {
      $("matchSetup").innerHTML = `<p class="status-completed">${esc(match.result.text)}</p>`;
    }
  }

  function deliveryLabel(delivery) {
    if (delivery.wicket) return "W";
    if (delivery.extraType === "wide") return `${delivery.extraRuns}Wd`;
    if (delivery.extraType === "noBall") return `${delivery.totalRuns}Nb`;
    if (delivery.extraType === "bye") return `${delivery.extraRuns}B`;
    if (delivery.extraType === "legBye") return `${delivery.extraRuns}Lb`;
    return String(delivery.batRuns);
  }

  function renderScoring(match) {
    const live = match && match.status === "live";
    $("scoringCard").classList.toggle("hidden", !live);
    if (!live) return;
    const innings = match.innings[match.currentInnings];
    $("inningsLabel").textContent = `${match.currentInnings + 1}${match.currentInnings ? "nd" : "st"} innings · ${teamName(innings.battingTeamId)}`;
    $("matchTitle").textContent = `${teamName(match.teamAId)} vs ${teamName(match.teamBId)}`;
    $("score").textContent = `${innings.runs}/${innings.wickets}`;
    $("oversLabel").textContent = `${E.oversText(innings.legalBalls)} / ${innings.maxOvers} overs`;
    $("striker").textContent = playerName(innings.strikerId);
    $("nonStriker").textContent = playerName(innings.nonStrikerId);
    $("bowler").textContent = playerName(innings.bowlerId);
    const crr = innings.legalBalls ? (innings.runs / (innings.legalBalls / 6)).toFixed(2) : "0.00";
    $("rate").textContent = match.currentInnings ? `CRR ${crr} · Target ${match.innings[0].runs + 1}` : `CRR ${crr}`;
    const last = innings.deliveries[innings.deliveries.length - 1];
    $("lastEvent").textContent = last ? `${deliveryLabel(last)}${last.endOfOver ? " — end of over; batters changed ends" : ""}` : "Ready for the first ball.";
    $("recentDeliveries").innerHTML = innings.deliveries.slice(-18).map((delivery) => `<span class="delivery ${delivery.wicket ? "wicket" : delivery.batRuns >= 4 ? "boundary" : ""}">${esc(deliveryLabel(delivery))}</span>`).join("");
  }

  function render(nextState) {
    state = nextState || E.emptyState();
    const has = Boolean(state.competition);
    $("setupCard").classList.toggle("hidden", has);
    $("competitionArea").classList.toggle("hidden", !has);
    if (!has) return;
    $("competitionTitle").textContent = `${state.competition.name} · ${state.competition.startDate}`;
    renderSchedule(); renderStandings();
    const match = E.currentMatch(state) || Object.values(state.matches).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))[0] || null;
    renderMatchSetup(match); renderScoring(match);
  }

  function openExtra(type) {
    const labels = { wide: "Wide", noBall: "No-ball", bye: "Bye", legBye: "Leg-bye" };
    const min = type === "wide" || type === "noBall" ? 1 : 1;
    modal(labels[type], `<div class="form-grid"><div><label>Extra runs</label><input name="extraRuns" type="number" min="${min}" max="7" value="1" required></div>${type === "noBall" ? '<div><label>Runs off the bat</label><input name="batRuns" type="number" min="0" max="6" value="0" required></div>' : ""}</div>`, (data) => E.scoreDelivery(state, { extraType: type, extraRuns: Number(data.get("extraRuns")), batRuns: Number(data.get("batRuns") || 0), completedRuns: type === "bye" || type === "legBye" ? Number(data.get("extraRuns")) : Number(data.get("batRuns") || 0) }));
  }

  function openWicket() {
    const innings = E.currentInnings(state);
    const current = [innings.strikerId, innings.nonStrikerId].map((id) => ({ id, name: playerName(id) }));
    const incoming = E.eligibleBatters(state, innings).map((player) => {
      const row = innings.batters[player.id];
      return { ...player, name: row && (row.retiredHurt || row.dismissal === "retired hurt") ? `${player.name} — retired hurt (${row.runs} runs)` : player.name };
    });
    const fielding = E.teamById(state, innings.bowlingTeamId).players;
    modal("Record wicket", `<div class="form-grid"><div><label>Dismissed batter</label><select name="dismissedId">${options(current)}</select></div><div><label>Dismissal</label><select name="type"><option>bowled</option><option>caught</option><option>lbw</option><option>run out</option><option>stumped</option><option>hit wicket</option><option>retired out</option></select></div><div><label>Incoming batter</label><select name="newBatterId">${incoming.length ? options(incoming) : '<option value="">All out</option>'}</select></div><div><label>Fielder (if applicable)</label><select name="fielderId"><option value="">None</option>${options(fielding)}</select></div></div>`, (data) => E.scoreDelivery(state, { batRuns: 0, wicket: { dismissedId: data.get("dismissedId"), type: data.get("type"), newBatterId: data.get("newBatterId"), fielderId: data.get("fielderId") } }));
  }

  function openRetiredHurt() {
    const innings = E.currentInnings(state);
    const current = [innings.strikerId, innings.nonStrikerId].map((id) => ({ id, name: playerName(id) }));
    const incoming = E.eligibleBatters(state, innings).map((player) => {
      const row = innings.batters[player.id];
      return { ...player, name: row && (row.retiredHurt || row.dismissal === "retired hurt") ? `${player.name} — returning retired hurt (${row.runs} runs)` : player.name };
    });
    modal("Retire batter hurt", `<p class="notice">This does not count as a wicket or a delivery. The batter keeps all runs and may return when a wicket falls or another batter retires.</p><div class="form-grid"><div><label>Retiring batter</label><select name="retiredId">${options(current)}</select></div><div><label>Incoming batter</label><select name="newBatterId">${incoming.length ? options(incoming) : '<option value="">No batter available</option>'}</select></div></div>`, (data) => E.retireBatterHurt(state, { retiredId: data.get("retiredId"), newBatterId: data.get("newBatterId") }));
  }

  function openChangePlayers() {
    const innings = E.currentInnings(state);
    const batting = E.teamById(state, innings.battingTeamId).players.filter((player) => {
      const row = innings.batters[player.id];
      const atCrease = player.id === innings.strikerId || player.id === innings.nonStrikerId;
      const retiredHurt = row && (row.retiredHurt || row.dismissal === "retired hurt");
      return (!row || !row.out) && (!retiredHurt || atCrease);
    });
    const bowling = E.teamById(state, innings.bowlingTeamId).players;
    modal("Change current players", `<div class="form-grid"><div><label>Striker</label><select name="strikerId">${options(batting, innings.strikerId)}</select></div><div><label>Non-striker</label><select name="nonStrikerId">${options(batting, innings.nonStrikerId)}</select></div><div><label>Bowler</label><select name="bowlerId">${options(bowling, innings.bowlerId)}</select></div></div>`, (data) => E.changePlayers(state, { strikerId: data.get("strikerId"), nonStrikerId: data.get("nonStrikerId"), bowlerId: data.get("bowlerId") }));
  }

  function openAwards(matchId) {
    const match = state.matches[matchId];
    const players = allPlayersForMatch(match);
    const awardField = (name, label, selected) => `<div><label>${label}</label><select name="${name}"><option value="">Not selected</option>${options(players, selected)}</select></div>`;
    modal("Match awards", `<div class="form-grid">${awardField("playerOfMatchId", "Player of the Match", match.awards.playerOfMatchId)}${awardField("bestBatterId", "Best batter", match.awards.bestBatterId)}${awardField("bestBowlerId", "Best bowler", match.awards.bestBowlerId)}${awardField("bestFielderId", "Best fielder", match.awards.bestFielderId)}</div>`, (data) => E.setAwards(state, matchId, Object.fromEntries(data.entries())));
  }

  function openMvp() {
    const players = state.competition.teams.flatMap((team) => team.players);
    modal("Tournament MVP", `<label>MVP</label><select name="playerId">${options(players, state.competition.tournamentMvpId)}</select>`, (data) => E.setTournamentMvp(state, data.get("playerId")));
  }

  $("teamCount").addEventListener("change", renderTeamEditors);
  renderTeamEditors();
  $("competitionDate").value = new Date().toISOString().slice(0, 10);

  $("competitionForm").addEventListener("submit", (event) => {
    event.preventDefault();
    try {
      const teams = Array.from(document.querySelectorAll(".team-editor")).map((editor) => ({ name: editor.querySelector(".team-name").value, players: editor.querySelector(".team-players").value.split(/\r?\n|,/).map((name) => name.trim()).filter(Boolean) }));
      const next = E.createCompetition(state, { name: $("competitionName").value, startDate: $("competitionDate").value, overs: Number($("overs").value), teamCount: Number($("teamCount").value), teams });
      persist(next, "Competition and schedule created");
    } catch (error) { showMessage(error.message || String(error), "error"); }
  });

  $("runButtons").innerHTML = [0, 1, 2, 3, 4, 5, 6].map((runs) => `<button class="btn ${runs >= 4 ? "warning" : ""}" data-runs="${runs}">${runs}</button>`).join("");
  $("runButtons").addEventListener("click", (event) => { const button = event.target.closest("[data-runs]"); if (button) persist(E.scoreDelivery(state, { batRuns: Number(button.dataset.runs) }), "Delivery saved"); });
  document.querySelectorAll(".extra").forEach((button) => button.addEventListener("click", () => openExtra(button.dataset.type)));
  $("wicketBtn").addEventListener("click", openWicket);
  $("retiredHurtBtn").addEventListener("click", openRetiredHurt);
  $("changePlayersBtn").addEventListener("click", openChangePlayers);
  $("undoBtn").addEventListener("click", () => { try { persist(E.undoLastDelivery(state), "Last delivery undone"); } catch (error) { showMessage(error.message, "error"); } });
  $("endInningsBtn").addEventListener("click", () => { if (confirm("End this innings now?")) persist(E.endInnings(state), "Innings ended"); });
  $("exportBtn").addEventListener("click", () => BoundaryStorage.exportState(state));
  $("resetBtn").addEventListener("click", () => { if (confirm("Start fresh? The current competition and matches will be removed, but reusable player profiles will be retained.")) persist({ ...E.emptyState(), playerProfiles: state.playerProfiles || {} }, "Competition reset"); });
  $("loginForm").addEventListener("submit", async (event) => { event.preventDefault(); showMessage(""); try { await BoundaryStorage.signIn($("loginEmail").value.trim(), $("loginPassword").value); toast("Signed in"); } catch (error) { showMessage(error.message || String(error), "error"); } });
  $("signOutBtn").addEventListener("click", () => BoundaryStorage.signOut());

  BoundaryStorage.initialize({ onState: render, onMode: setMode, onAuth });
})();

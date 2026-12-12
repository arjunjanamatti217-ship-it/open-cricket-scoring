(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.BoundaryEngine = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const BALLS_PER_OVER = 6;
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const uid = (prefix = "id") => `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const normalize = (text) => String(text || "").trim().toLowerCase().replace(/\s+/g, " ");
  const nowIso = () => new Date().toISOString();

  function emptyState() {
    return {
      version: 5,
      competition: null,
      matches: {},
      activeMatchId: null,
      playerProfiles: {},
      updatedAt: nowIso()
    };
  }

  function assert(condition, message) {
    if (!condition) throw new Error(message);
  }

  function resolveProfiles(existingProfiles, teams) {
    const profiles = clone(existingProfiles || {});
    const byName = {};
    Object.values(profiles).forEach((profile) => { byName[normalize(profile.name)] = profile; });
    const seenAcrossTeams = new Set();

    const resolvedTeams = teams.map((team, teamIndex) => {
      const teamName = String(team.name || "").trim();
      assert(teamName, `Team ${teamIndex + 1} needs a name.`);
      const names = (team.players || []).map((name) => String(name || "").trim()).filter(Boolean);
      assert(names.length >= 2, `${teamName} needs at least two players.`);
      const local = new Set();
      const players = names.map((name) => {
        const key = normalize(name);
        assert(!local.has(key), `${name} appears twice in ${teamName}.`);
        assert(!seenAcrossTeams.has(key), `${name} cannot play for two teams in the same competition.`);
        local.add(key);
        seenAcrossTeams.add(key);
        let profile = byName[key];
        if (!profile) {
          profile = {
            id: uid("player"),
            name,
            role: "All-rounder",
            createdAt: nowIso(),
            updatedAt: nowIso()
          };
          profiles[profile.id] = profile;
          byName[key] = profile;
        } else {
          profile.name = name;
          profile.updatedAt = nowIso();
        }
        return { id: profile.id, name: profile.name, role: profile.role || "All-rounder" };
      });
      return { id: uid("team"), name: teamName, players };
    });
    return { profiles, teams: resolvedTeams };
  }

  function roundRobinFixtures(teams) {
    const ids = teams.map((team) => team.id);
    if (ids.length === 2) {
      return [{ id: uid("fixture"), order: 1, round: 1, type: "single", teamAId: ids[0], teamBId: ids[1], status: "scheduled", matchId: null }];
    }
    const pairs = [
      [0, 1, 1], [2, 3, 1],
      [0, 2, 2], [1, 3, 2],
      [0, 3, 3], [1, 2, 3]
    ];
    return pairs.map(([a, b, round], index) => ({
      id: uid("fixture"), order: index + 1, round, type: "league",
      teamAId: ids[a], teamBId: ids[b], status: "scheduled", matchId: null
    }));
  }

  function createCompetition(previousState, details) {
    const state = clone(previousState || emptyState());
    const format = Number(details.teamCount);
    assert(format === 2 || format === 4, "Choose either two or four teams.");
    assert(String(details.name || "").trim(), "Competition name is required.");
    assert(String(details.startDate || "").trim(), "Start date is required.");
    const overs = Number(details.overs);
    assert(Number.isInteger(overs) && overs > 0 && overs <= 50, "Overs must be a whole number from 1 to 50.");
    assert((details.teams || []).length === format, `Enter exactly ${format} teams.`);
    const teamNames = new Set();
    details.teams.forEach((team) => {
      const key = normalize(team.name);
      assert(key && !teamNames.has(key), "Team names must be unique.");
      teamNames.add(key);
    });

    const resolved = resolveProfiles(state.playerProfiles, details.teams);
    state.competition = {
      id: uid("competition"),
      name: String(details.name).trim(),
      startDate: details.startDate,
      overs,
      format,
      status: "scheduled",
      teams: resolved.teams,
      schedule: roundRobinFixtures(resolved.teams),
      tournamentMvpId: null,
      createdAt: nowIso(),
      updatedAt: nowIso()
    };
    state.matches = {};
    state.activeMatchId = null;
    state.playerProfiles = resolved.profiles;
    state.updatedAt = nowIso();
    return state;
  }

  function teamById(state, teamId) {
    return state.competition && state.competition.teams.find((team) => team.id === teamId);
  }

  function playerById(state, playerId) {
    return state.playerProfiles[playerId] || null;
  }

  function fixtureById(state, fixtureId) {
    return state.competition.schedule.find((fixture) => fixture.id === fixtureId);
  }

  function reorderFixture(inputState, fixtureId, direction) {
    const state = clone(inputState);
    const movable = state.competition.schedule
      .filter((fixture) => fixture.type !== "final" && fixture.status === "scheduled")
      .sort((a, b) => a.order - b.order);
    const index = movable.findIndex((fixture) => fixture.id === fixtureId);
    const target = index + Number(direction);
    if (index < 0 || target < 0 || target >= movable.length) return state;
    const a = fixtureById(state, movable[index].id);
    const b = fixtureById(state, movable[target].id);
    [a.order, b.order] = [b.order, a.order];
    state.competition.updatedAt = nowIso();
    state.updatedAt = nowIso();
    return state;
  }

  function blankInnings(battingTeamId, bowlingTeamId, maxOvers) {
    return {
      battingTeamId, bowlingTeamId, maxOvers,
      runs: 0, wickets: 0, legalBalls: 0,
      strikerId: null, nonStrikerId: null, bowlerId: null,
      batters: {}, bowlers: {},
      extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0 },
      deliveries: [], fallOfWickets: [], retirements: [], completed: false, endReason: null
    };
  }

  function ensurePlayerInTeam(state, teamId, playerId, label) {
    const team = teamById(state, teamId);
    assert(team && team.players.some((player) => player.id === playerId), `${label} must be selected from ${team ? team.name : "the correct team"}.`);
  }

  function ensureBatterRow(innings, playerId) {
    if (!innings.batters[playerId]) {
      innings.batters[playerId] = { playerId, runs: 0, balls: 0, fours: 0, sixes: 0, out: false, retiredHurt: false, dismissal: "not out" };
    }
    return innings.batters[playerId];
  }

  function activateBatter(innings, playerId) {
    const row = ensureBatterRow(innings, playerId);
    if (row.retiredHurt || row.dismissal === "retired hurt") {
      row.retiredHurt = false;
      row.dismissal = "not out";
    }
    return row;
  }

  function ensureBowlerRow(innings, playerId) {
    if (!innings.bowlers[playerId]) {
      innings.bowlers[playerId] = { playerId, balls: 0, runs: 0, wickets: 0, wides: 0, noBalls: 0 };
    }
    return innings.bowlers[playerId];
  }

  function setOpeners(state, match, innings, strikerId, nonStrikerId, bowlerId) {
    assert(strikerId && nonStrikerId && bowlerId, "Select two batters and a bowler.");
    assert(strikerId !== nonStrikerId, "Striker and non-striker must be different players.");
    ensurePlayerInTeam(state, innings.battingTeamId, strikerId, "Striker");
    ensurePlayerInTeam(state, innings.battingTeamId, nonStrikerId, "Non-striker");
    ensurePlayerInTeam(state, innings.bowlingTeamId, bowlerId, "Bowler");
    innings.strikerId = strikerId;
    innings.nonStrikerId = nonStrikerId;
    innings.bowlerId = bowlerId;
    activateBatter(innings, strikerId);
    activateBatter(innings, nonStrikerId);
    ensureBowlerRow(innings, bowlerId);
    match.status = "live";
  }

  function startMatch(inputState, options) {
    const state = clone(inputState);
    assert(state.competition, "Create a competition first.");
    assert(!state.activeMatchId, "Finish the current live match before starting another.");
    const fixture = fixtureById(state, options.fixtureId);
    assert(fixture && fixture.status === "scheduled", "Choose a scheduled match.");
    assert([fixture.teamAId, fixture.teamBId].includes(options.tossWinnerId), "Choose a valid toss winner.");
    assert(options.decision === "bat" || options.decision === "bowl", "Choose whether the toss winner bats or bowls.");
    const loserId = fixture.teamAId === options.tossWinnerId ? fixture.teamBId : fixture.teamAId;
    const battingFirstId = options.decision === "bat" ? options.tossWinnerId : loserId;
    const bowlingFirstId = battingFirstId === fixture.teamAId ? fixture.teamBId : fixture.teamAId;
    const match = {
      id: uid("match"), fixtureId: fixture.id, date: options.date || new Date().toISOString().slice(0, 10),
      teamAId: fixture.teamAId, teamBId: fixture.teamBId, type: fixture.type,
      status: "setup", toss: { winnerId: options.tossWinnerId, decision: options.decision },
      battingFirstId, bowlingFirstId, currentInnings: 0,
      innings: [blankInnings(battingFirstId, bowlingFirstId, state.competition.overs)],
      result: null,
      awards: { playerOfMatchId: null, bestBatterId: null, bestBowlerId: null, bestFielderId: null },
      createdAt: nowIso(), updatedAt: nowIso()
    };
    setOpeners(state, match, match.innings[0], options.strikerId, options.nonStrikerId, options.bowlerId);
    state.matches[match.id] = match;
    state.activeMatchId = match.id;
    fixture.status = "live";
    fixture.matchId = match.id;
    state.competition.status = "live";
    state.competition.updatedAt = nowIso();
    state.updatedAt = nowIso();
    return state;
  }

  function startSecondInnings(inputState, options) {
    const state = clone(inputState);
    const match = state.matches[options.matchId || state.activeMatchId];
    assert(match && match.status === "inningsBreak", "The match is not at an innings break.");
    const first = match.innings[0];
    const second = blankInnings(first.bowlingTeamId, first.battingTeamId, first.maxOvers);
    setOpeners(state, match, second, options.strikerId, options.nonStrikerId, options.bowlerId);
    match.innings.push(second);
    match.currentInnings = 1;
    match.updatedAt = nowIso();
    state.updatedAt = nowIso();
    return state;
  }

  function currentMatch(state) {
    return state.activeMatchId ? state.matches[state.activeMatchId] : null;
  }

  function currentInnings(state) {
    const match = currentMatch(state);
    return match ? match.innings[match.currentInnings] : null;
  }

  function swapBatters(innings) {
    [innings.strikerId, innings.nonStrikerId] = [innings.nonStrikerId, innings.strikerId];
  }

  function allOut(state, innings) {
    const team = teamById(state, innings.battingTeamId);
    const ableToBat = team.players.filter((player) => {
      const row = innings.batters[player.id];
      return !row || !row.out;
    });
    return ableToBat.length < 2;
  }

  function oversText(legalBalls) {
    return `${Math.floor(legalBalls / BALLS_PER_OVER)}.${legalBalls % BALLS_PER_OVER}`;
  }

  function finishMatch(state, match, reason) {
    const first = match.innings[0];
    const second = match.innings[1];
    match.status = "completed";
    match.completedAt = nowIso();
    if (second.runs > first.runs) {
      match.result = { winnerId: second.battingTeamId, text: `${teamById(state, second.battingTeamId).name} won by ${Math.max(0, teamById(state, second.battingTeamId).players.length - 1 - second.wickets)} wickets` };
    } else if (second.runs < first.runs) {
      match.result = { winnerId: first.battingTeamId, text: `${teamById(state, first.battingTeamId).name} won by ${first.runs - second.runs} runs` };
    } else {
      match.result = { winnerId: null, text: "Match tied" };
    }
    match.result.reason = reason;
    const fixture = fixtureById(state, match.fixtureId);
    fixture.status = "completed";
    state.activeMatchId = null;
    ensureFinalFixture(state);
    const stillOpen = state.competition.schedule.some((item) => item.status !== "completed");
    state.competition.status = stillOpen ? "live" : "completed";
  }

  function completeInnings(state, match, innings, reason) {
    innings.completed = true;
    innings.endReason = reason;
    if (match.currentInnings === 0) {
      match.status = "inningsBreak";
    } else {
      finishMatch(state, match, reason);
    }
  }

  function scoreDelivery(inputState, payload) {
    const state = clone(inputState);
    const match = currentMatch(state);
    assert(match && match.status === "live", "No innings is ready for scoring.");
    const innings = match.innings[match.currentInnings];
    assert(innings.strikerId && innings.nonStrikerId && innings.bowlerId, "Select the current players first.");
    match._lastUndo = { inningsIndex: match.currentInnings, innings: clone(innings) };

    const batRuns = Number(payload.batRuns || 0);
    const extraType = payload.extraType || null;
    const extraRuns = Number(payload.extraRuns || 0);
    const completedRuns = payload.completedRuns == null ? (extraType === "bye" || extraType === "legBye" ? extraRuns : batRuns) : Number(payload.completedRuns);
    assert(Number.isInteger(batRuns) && batRuns >= 0 && batRuns <= 7, "Bat runs must be from 0 to 7.");
    assert(Number.isInteger(extraRuns) && extraRuns >= 0, "Extra runs must be zero or more.");
    assert(!extraType || ["wide", "noBall", "bye", "legBye"].includes(extraType), "Unknown extra type.");
    if (extraType === "wide" || extraType === "noBall") assert(extraRuns >= 1, "A wide or no-ball must add at least one extra.");

    const legal = extraType !== "wide" && extraType !== "noBall";
    const strikerAtStart = innings.strikerId;
    const bowlerId = innings.bowlerId;
    const batter = ensureBatterRow(innings, strikerAtStart);
    const bowler = ensureBowlerRow(innings, bowlerId);
    const totalRuns = batRuns + extraRuns;

    batter.runs += batRuns;
    if (legal) batter.balls += 1;
    if (batRuns === 4) batter.fours += 1;
    if (batRuns === 6) batter.sixes += 1;
    innings.runs += totalRuns;
    if (extraType === "wide") { innings.extras.wides += extraRuns; bowler.wides += extraRuns; }
    if (extraType === "noBall") { innings.extras.noBalls += extraRuns; bowler.noBalls += extraRuns; }
    if (extraType === "bye") innings.extras.byes += extraRuns;
    if (extraType === "legBye") innings.extras.legByes += extraRuns;
    bowler.runs += (extraType === "bye" || extraType === "legBye") ? batRuns : totalRuns;
    if (legal) { innings.legalBalls += 1; bowler.balls += 1; }

    const delivery = {
      id: uid("ball"), number: innings.deliveries.length + 1,
      over: oversText(Math.max(0, innings.legalBalls - (legal ? 1 : 0))),
      strikerId: strikerAtStart, bowlerId, batRuns, extraType, extraRuns, totalRuns,
      legal, wicket: null, at: nowIso()
    };

    if (completedRuns % 2 === 1) swapBatters(innings);

    if (payload.wicket) {
      const dismissedId = payload.wicket.dismissedId || strikerAtStart;
      assert([innings.strikerId, innings.nonStrikerId].includes(dismissedId), "The dismissed player must be one of the current batters.");
      const dismissalType = payload.wicket.type || "bowled";
      const countsAsWicket = dismissalType !== "retired hurt";
      const dismissed = ensureBatterRow(innings, dismissedId);
      dismissed.out = countsAsWicket;
      dismissed.dismissal = dismissalType;
      if (countsAsWicket) {
        innings.wickets += 1;
        if (!["run out", "retired out", "obstructing the field"].includes(dismissalType)) bowler.wickets += 1;
        innings.fallOfWickets.push({ wicket: innings.wickets, score: innings.runs, playerId: dismissedId, over: oversText(innings.legalBalls) });
      }
      const team = teamById(state, innings.battingTeamId);
      const replacementId = payload.wicket.newBatterId || null;
      const isAllOut = allOut(state, innings);
      if (!isAllOut) {
        assert(replacementId, "Select the incoming batter.");
        assert(team.players.some((player) => player.id === replacementId), "Incoming batter must belong to the batting team.");
        assert(replacementId !== innings.strikerId && replacementId !== innings.nonStrikerId, "Incoming batter is already at the crease.");
        const existing = innings.batters[replacementId];
        assert(!existing || !existing.out, "A dismissed batter cannot return.");
        if (innings.strikerId === dismissedId) innings.strikerId = replacementId;
        else innings.nonStrikerId = replacementId;
        activateBatter(innings, replacementId);
      }
      delivery.wicket = { dismissedId, type: dismissalType, fielderId: payload.wicket.fielderId || null, newBatterId: replacementId };
    }

    const endOfOver = legal && innings.legalBalls % BALLS_PER_OVER === 0;
    if (endOfOver && !allOut(state, innings)) swapBatters(innings);
    delivery.endOfOver = endOfOver;
    innings.deliveries.push(delivery);

    const chaseComplete = match.currentInnings === 1 && innings.runs > match.innings[0].runs;
    const quotaComplete = innings.legalBalls >= innings.maxOvers * BALLS_PER_OVER;
    if (chaseComplete) completeInnings(state, match, innings, "target reached");
    else if (allOut(state, innings)) completeInnings(state, match, innings, "all out");
    else if (quotaComplete) completeInnings(state, match, innings, "overs completed");

    match.updatedAt = nowIso();
    state.competition.updatedAt = nowIso();
    state.updatedAt = nowIso();
    return state;
  }

  function retireBatterHurt(inputState, options) {
    const state = clone(inputState);
    const match = currentMatch(state);
    assert(match && match.status === "live", "No live innings is ready for a retirement.");
    const innings = match.innings[match.currentInnings];
    const retiredId = options.retiredId;
    const replacementId = options.newBatterId;
    assert([innings.strikerId, innings.nonStrikerId].includes(retiredId), "The retiring player must be one of the current batters.");
    assert(replacementId, "Select the incoming batter.");
    ensurePlayerInTeam(state, innings.battingTeamId, replacementId, "Incoming batter");
    assert(replacementId !== innings.strikerId && replacementId !== innings.nonStrikerId, "Incoming batter is already at the crease.");
    const replacement = innings.batters[replacementId];
    assert(!replacement || !replacement.out, "A dismissed batter cannot return.");

    const retired = ensureBatterRow(innings, retiredId);
    retired.out = false;
    retired.retiredHurt = true;
    retired.dismissal = "retired hurt";
    if (!Array.isArray(innings.retirements)) innings.retirements = [];
    innings.retirements.push({ playerId: retiredId, replacementId, score: innings.runs, over: oversText(innings.legalBalls), at: nowIso() });

    if (innings.strikerId === retiredId) innings.strikerId = replacementId;
    else innings.nonStrikerId = replacementId;
    activateBatter(innings, replacementId);
    match.updatedAt = nowIso();
    state.competition.updatedAt = nowIso();
    state.updatedAt = nowIso();
    return state;
  }

  function endInnings(inputState) {
    const state = clone(inputState);
    const match = currentMatch(state);
    assert(match && match.status === "live", "No live innings to end.");
    const innings = match.innings[match.currentInnings];
    completeInnings(state, match, innings, "ended by scorer");
    match.updatedAt = nowIso();
    state.competition.updatedAt = nowIso();
    state.updatedAt = nowIso();
    return state;
  }

  function changePlayers(inputState, options) {
    const state = clone(inputState);
    const match = currentMatch(state);
    assert(match && match.status === "live", "No live match.");
    const innings = match.innings[match.currentInnings];
    assert(options.strikerId !== options.nonStrikerId, "Choose two different batters.");
    [options.strikerId, options.nonStrikerId].forEach((id) => {
      ensurePlayerInTeam(state, innings.battingTeamId, id, "Batter");
      const row = innings.batters[id];
      assert(!row || !row.out, "A dismissed batter cannot return.");
      assert(!row || !(row.retiredHurt || row.dismissal === "retired hurt") || id === innings.strikerId || id === innings.nonStrikerId, "A retired-hurt batter can return only when a wicket falls or another batter retires.");
      ensureBatterRow(innings, id);
    });
    ensurePlayerInTeam(state, innings.bowlingTeamId, options.bowlerId, "Bowler");
    innings.strikerId = options.strikerId;
    innings.nonStrikerId = options.nonStrikerId;
    innings.bowlerId = options.bowlerId;
    ensureBowlerRow(innings, options.bowlerId);
    match.updatedAt = nowIso();
    state.updatedAt = nowIso();
    return state;
  }

  function undoLastDelivery(inputState) {
    const state = clone(inputState);
    const match = currentMatch(state);
    assert(match && match.status === "live", "Undo is available only during a live innings.");
    assert(match._lastUndo && match._lastUndo.inningsIndex === match.currentInnings, "There is no delivery to undo.");
    match.innings[match.currentInnings] = match._lastUndo.innings;
    match._lastUndo = null;
    match.updatedAt = nowIso();
    state.updatedAt = nowIso();
    return state;
  }

  function matchPointsAndNrr(state) {
    const rows = {};
    state.competition.teams.forEach((team) => {
      rows[team.id] = { teamId: team.id, played: 0, won: 0, lost: 0, tied: 0, points: 0, runsFor: 0, ballsFor: 0, runsAgainst: 0, ballsAgainst: 0, nrr: 0 };
    });
    state.competition.schedule.filter((fixture) => fixture.type === "league" && fixture.status === "completed").forEach((fixture) => {
      const match = state.matches[fixture.matchId];
      if (!match || match.innings.length < 2) return;
      match.innings.forEach((innings) => {
        const own = rows[innings.battingTeamId];
        const opp = rows[innings.bowlingTeamId];
        const team = teamById(state, innings.battingTeamId);
        const effectiveBalls = innings.wickets >= team.players.length - 1 ? innings.maxOvers * BALLS_PER_OVER : innings.legalBalls;
        own.runsFor += innings.runs;
        own.ballsFor += effectiveBalls;
        opp.runsAgainst += innings.runs;
        opp.ballsAgainst += effectiveBalls;
      });
      [fixture.teamAId, fixture.teamBId].forEach((id) => { rows[id].played += 1; });
      if (match.result.winnerId) {
        const loserId = match.result.winnerId === fixture.teamAId ? fixture.teamBId : fixture.teamAId;
        rows[match.result.winnerId].won += 1;
        rows[match.result.winnerId].points += 2;
        rows[loserId].lost += 1;
      } else {
        rows[fixture.teamAId].tied += 1;
        rows[fixture.teamBId].tied += 1;
        rows[fixture.teamAId].points += 1;
        rows[fixture.teamBId].points += 1;
      }
    });
    Object.values(rows).forEach((row) => {
      const forRate = row.ballsFor ? row.runsFor / (row.ballsFor / BALLS_PER_OVER) : 0;
      const againstRate = row.ballsAgainst ? row.runsAgainst / (row.ballsAgainst / BALLS_PER_OVER) : 0;
      row.nrr = Number((forRate - againstRate).toFixed(3));
    });
    return Object.values(rows).sort((a, b) => b.points - a.points || b.nrr - a.nrr || b.won - a.won);
  }

  function ensureFinalFixture(state) {
    if (!state.competition || state.competition.format !== 4) return;
    if (state.competition.schedule.some((fixture) => fixture.type === "final")) return;
    const league = state.competition.schedule.filter((fixture) => fixture.type === "league");
    if (league.length !== 6 || league.some((fixture) => fixture.status !== "completed")) return;
    const top = matchPointsAndNrr(state).slice(0, 2);
    state.competition.schedule.push({
      id: uid("fixture"), order: 7, round: 4, type: "final",
      teamAId: top[0].teamId, teamBId: top[1].teamId, status: "scheduled", matchId: null
    });
  }

  function setAwards(inputState, matchId, awards) {
    const state = clone(inputState);
    const match = state.matches[matchId];
    assert(match && match.status === "completed", "Awards can be saved after a match is complete.");
    const participants = new Set([
      ...teamById(state, match.teamAId).players.map((player) => player.id),
      ...teamById(state, match.teamBId).players.map((player) => player.id)
    ]);
    Object.values(awards).filter(Boolean).forEach((id) => assert(participants.has(id), "Award winner must have played in the match."));
    match.awards = { ...match.awards, ...awards };
    match.updatedAt = nowIso();
    state.updatedAt = nowIso();
    return state;
  }

  function setTournamentMvp(inputState, playerId) {
    const state = clone(inputState);
    assert(state.competition && state.playerProfiles[playerId], "Choose a registered player.");
    state.competition.tournamentMvpId = playerId;
    state.competition.updatedAt = nowIso();
    state.updatedAt = nowIso();
    return state;
  }

  function playerStatistics(state) {
    const stats = {};
    Object.values(state.playerProfiles || {}).forEach((profile) => {
      stats[profile.id] = { playerId: profile.id, name: profile.name, matches: 0, runs: 0, balls: 0, highest: 0, notOuts: 0, wickets: 0, ballsBowled: 0, runsConceded: 0, catches: 0, runOuts: 0, playerOfMatch: 0, bestBatter: 0, bestBowler: 0, bestFielder: 0, tournamentMvp: 0 };
    });
    Object.values(state.matches || {}).filter((match) => match.status === "completed").forEach((match) => {
      const participants = new Set();
      match.innings.forEach((innings) => {
        Object.values(innings.batters).forEach((row) => {
          const item = stats[row.playerId]; if (!item) return;
          participants.add(row.playerId); item.runs += row.runs; item.balls += row.balls; item.highest = Math.max(item.highest, row.runs); if (!row.out) item.notOuts += 1;
        });
        Object.values(innings.bowlers).forEach((row) => {
          const item = stats[row.playerId]; if (!item) return;
          participants.add(row.playerId); item.wickets += row.wickets; item.ballsBowled += row.balls; item.runsConceded += row.runs;
        });
        innings.deliveries.forEach((delivery) => {
          const wicket = delivery.wicket;
          if (!wicket || !wicket.fielderId || !stats[wicket.fielderId]) return;
          if (wicket.type === "caught" || wicket.type === "stumped") stats[wicket.fielderId].catches += 1;
          if (wicket.type === "run out") stats[wicket.fielderId].runOuts += 1;
        });
      });
      participants.forEach((id) => { stats[id].matches += 1; });
      const awards = match.awards || {};
      if (stats[awards.playerOfMatchId]) stats[awards.playerOfMatchId].playerOfMatch += 1;
      if (stats[awards.bestBatterId]) stats[awards.bestBatterId].bestBatter += 1;
      if (stats[awards.bestBowlerId]) stats[awards.bestBowlerId].bestBowler += 1;
      if (stats[awards.bestFielderId]) stats[awards.bestFielderId].bestFielder += 1;
    });
    if (state.competition && stats[state.competition.tournamentMvpId]) stats[state.competition.tournamentMvpId].tournamentMvp += 1;
    return Object.values(stats).map((item) => ({
      ...item,
      battingAverage: Number((item.runs / Math.max(1, item.matches - item.notOuts)).toFixed(2)),
      strikeRate: Number((item.balls ? item.runs * 100 / item.balls : 0).toFixed(2)),
      economy: Number((item.ballsBowled ? item.runsConceded / (item.ballsBowled / BALLS_PER_OVER) : 0).toFixed(2))
    }));
  }

  function eligibleBatters(state, innings) {
    const team = teamById(state, innings.battingTeamId);
    return team.players.filter((player) => {
      const row = innings.batters[player.id];
      return player.id !== innings.strikerId && player.id !== innings.nonStrikerId && (!row || !row.out);
    });
  }

  return {
    BALLS_PER_OVER, emptyState, createCompetition, reorderFixture, startMatch, startSecondInnings,
    scoreDelivery, retireBatterHurt, endInnings, changePlayers, undoLastDelivery, setAwards, setTournamentMvp,
    currentMatch, currentInnings, teamById, playerById, fixtureById, eligibleBatters,
    matchPointsAndNrr, playerStatistics, oversText, clone
  };
});

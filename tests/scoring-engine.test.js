const assert = require("assert");
const E = require("../js/scoring-engine.js");

function team(name, count = 3) {
  return { name, players: Array.from({ length: count }, (_, index) => `${name} Player ${index + 1}`) };
}

function twoTeamState(overs = 1, playerCount = 3) {
  return E.createCompetition(E.emptyState(), {
    name: "Test Match", startDate: "2026-12-12", overs, teamCount: 2,
    teams: [team("Alpha", playerCount), team("Beta", playerCount)]
  });
}

function start(state) {
  const fixture = state.competition.schedule[0];
  const alpha = state.competition.teams[0];
  const beta = state.competition.teams[1];
  return E.startMatch(state, {
    fixtureId: fixture.id, tossWinnerId: alpha.id, decision: "bat", date: "2026-12-12",
    strikerId: alpha.players[0].id, nonStrikerId: alpha.players[1].id, bowlerId: beta.players[0].id
  });
}

(function testCompetitionAndProfiles() {
  const state = twoTeamState();
  assert.equal(state.version, 5, "v5.1 must remain compatible with the existing Firebase v5 document");
  assert.equal(state.competition.schedule.length, 1);
  assert.equal(Object.keys(state.playerProfiles).length, 6);
  assert.equal(state.competition.schedule[0].type, "single");
})();

(function testFourTeamSchedule() {
  const state = E.createCompetition(E.emptyState(), {
    name: "League", startDate: "2026-12-12", overs: 5, teamCount: 4,
    teams: [team("A"), team("B"), team("C"), team("D")]
  });
  assert.equal(state.competition.schedule.length, 6);
  const appearances = {};
  state.competition.schedule.forEach((fixture) => {
    appearances[fixture.teamAId] = (appearances[fixture.teamAId] || 0) + 1;
    appearances[fixture.teamBId] = (appearances[fixture.teamBId] || 0) + 1;
  });
  assert.deepEqual(Object.values(appearances).sort(), [3, 3, 3, 3]);
})();

(function testOddRunAndOverEndRotation() {
  let state = start(twoTeamState());
  const innings = E.currentInnings(state);
  const originalStriker = innings.strikerId;
  const originalNonStriker = innings.nonStrikerId;
  state = E.scoreDelivery(state, { batRuns: 1 });
  assert.equal(E.currentInnings(state).strikerId, originalNonStriker, "odd run must change strike");
  for (let i = 0; i < 5; i += 1) state = E.scoreDelivery(state, { batRuns: 0 });
  assert.equal(state.matches[state.activeMatchId].status, "inningsBreak");
  const completed = state.matches[state.activeMatchId].innings[0];
  assert.equal(completed.strikerId, originalStriker, "end of over must change ends after the odd run change");
})();

(function testWideDoesNotUseLegalBall() {
  let state = start(twoTeamState(2));
  state = E.scoreDelivery(state, { extraType: "wide", extraRuns: 1, batRuns: 0, completedRuns: 0 });
  assert.equal(E.currentInnings(state).legalBalls, 0);
  assert.equal(E.currentInnings(state).runs, 1);
})();

(function testWicketEligibilityAndAllOut() {
  let state = start(twoTeamState(2));
  let innings = E.currentInnings(state);
  const third = E.eligibleBatters(state, innings)[0];
  state = E.scoreDelivery(state, { batRuns: 0, wicket: { dismissedId: innings.strikerId, type: "bowled", newBatterId: third.id } });
  innings = E.currentInnings(state);
  assert.equal(innings.wickets, 1);
  assert.equal(innings.strikerId, third.id);
  assert(!E.eligibleBatters(state, innings).some((player) => player.id === innings.nonStrikerId));
})();

(function testRetiredHurtReturnsAfterWicketWithScoreIntact() {
  let state = start(twoTeamState(5, 4));
  const alpha = state.competition.teams[0];
  const retiredId = alpha.players[0].id;
  const replacementId = alpha.players[2].id;
  state = E.scoreDelivery(state, { batRuns: 4 });
  state = E.retireBatterHurt(state, { retiredId, newBatterId: replacementId });
  let innings = E.currentInnings(state);
  assert.equal(innings.wickets, 0, "retired hurt must not add a wicket");
  assert.equal(innings.legalBalls, 1, "retirement must not consume a delivery");
  assert.equal(innings.deliveries.length, 1, "retirement must not create a delivery record");
  assert.equal(innings.batters[retiredId].runs, 4, "retired batter must keep prior runs");
  assert.equal(innings.batters[retiredId].balls, 1, "retired batter must keep prior balls");
  assert.equal(innings.batters[retiredId].retiredHurt, true);
  assert(E.eligibleBatters(state, innings).some((player) => player.id === retiredId), "retired batter must be available after the next event");
  assert.throws(() => E.changePlayers(state, { strikerId: retiredId, nonStrikerId: innings.nonStrikerId, bowlerId: innings.bowlerId }), /only when a wicket falls or another batter retires/);

  state = E.scoreDelivery(state, { batRuns: 0, wicket: { dismissedId: replacementId, type: "bowled", newBatterId: retiredId } });
  innings = E.currentInnings(state);
  assert.equal(innings.strikerId, retiredId, "retired batter must be able to return after a wicket");
  assert.equal(innings.batters[retiredId].runs, 4, "returning batter must resume the same innings");
  assert.equal(innings.batters[retiredId].retiredHurt, false);
  assert.equal(innings.batters[retiredId].dismissal, "not out");
})();

(function testRetiredHurtReturnsWhenAnotherBatterRetires() {
  let state = start(twoTeamState(5, 4));
  const alpha = state.competition.teams[0];
  const first = alpha.players[0].id;
  const third = alpha.players[2].id;
  state = E.retireBatterHurt(state, { retiredId: first, newBatterId: third });
  state = E.retireBatterHurt(state, { retiredId: third, newBatterId: first });
  const innings = E.currentInnings(state);
  assert.equal(innings.strikerId, first, "first retired batter must be able to return for another retirement");
  assert.equal(innings.wickets, 0);
  assert.equal(innings.legalBalls, 0);
  assert.equal(innings.retirements.length, 2);
})();

(function testReturnableRetiredHurtPreventsEarlyAllOut() {
  let state = start(twoTeamState(5, 4));
  const alpha = state.competition.teams[0];
  const first = alpha.players[0].id;
  const third = alpha.players[2].id;
  const fourth = alpha.players[3].id;
  state = E.retireBatterHurt(state, { retiredId: first, newBatterId: third });
  state = E.scoreDelivery(state, { batRuns: 0, wicket: { dismissedId: third, type: "bowled", newBatterId: fourth } });
  state = E.scoreDelivery(state, { batRuns: 0, wicket: { dismissedId: fourth, type: "bowled", newBatterId: first } });
  assert.equal(state.matches[state.activeMatchId].status, "live", "innings must continue while the retired batter can return");
  assert.equal(E.currentInnings(state).strikerId, first);
  const matchId = state.activeMatchId;
  state = E.scoreDelivery(state, { batRuns: 0, wicket: { dismissedId: first, type: "bowled" } });
  assert.equal(state.matches[matchId].status, "inningsBreak", "innings must end after the returned batter is finally dismissed");
  assert.equal(state.matches[matchId].innings[0].endReason, "all out");
})();

(function testUndo() {
  let state = start(twoTeamState(2));
  state = E.scoreDelivery(state, { batRuns: 4 });
  assert.equal(E.currentInnings(state).runs, 4);
  state = E.undoLastDelivery(state);
  assert.equal(E.currentInnings(state).runs, 0);
  assert.equal(E.currentInnings(state).deliveries.length, 0);
})();

(function testCompleteMatchAndStats() {
  let state = start(twoTeamState(1));
  state = E.scoreDelivery(state, { batRuns: 1 });
  for (let i = 0; i < 5; i += 1) state = E.scoreDelivery(state, { batRuns: 0 });
  const matchId = state.activeMatchId;
  const match = state.matches[matchId];
  const chasing = E.teamById(state, match.innings[0].bowlingTeamId);
  const defending = E.teamById(state, match.innings[0].battingTeamId);
  state = E.startSecondInnings(state, { matchId, strikerId: chasing.players[0].id, nonStrikerId: chasing.players[1].id, bowlerId: defending.players[0].id });
  state = E.scoreDelivery(state, { batRuns: 2 });
  assert.equal(state.matches[matchId].status, "completed");
  assert.equal(state.activeMatchId, null);
  state = E.setAwards(state, matchId, { playerOfMatchId: chasing.players[0].id });
  const stats = E.playerStatistics(state);
  assert.equal(stats.find((row) => row.playerId === chasing.players[0].id).playerOfMatch, 1);
})();

console.log("All Boundary Board scoring-engine tests passed.");

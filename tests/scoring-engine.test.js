const assert = require("assert");
const E = require("../js/scoring-engine.js");

function team(name, count = 3) {
  return { name, players: Array.from({ length: count }, (_, index) => `${name} Player ${index + 1}`) };
}

function twoTeamState(overs = 1) {
  return E.createCompetition(E.emptyState(), {
    name: "Test Match", startDate: "2026-12-12", overs, teamCount: 2,
    teams: [team("Alpha"), team("Beta")]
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

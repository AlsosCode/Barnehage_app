const express = require('express');
const router = express.Router();
const predictor = require('../utils/footballPredictor');

// GET /api/football/teams
router.get('/teams', (req, res) => {
  try {
    const teams = predictor.getAllTeams();
    res.json(teams);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/football/standings
router.get('/standings', (req, res) => {
  try {
    const standings = predictor.getGroupStandings();
    res.json(standings);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/football/matches/recent
router.get('/matches/recent', (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 12;
    const matches = predictor.getRecentMatches(limit);
    res.json(matches);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/football/history
router.get('/history', (req, res) => {
  try {
    const history = predictor.getWorldCupHistory();
    res.json(history);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/football/predict
// Body: { homeTeam: "ARG", awayTeam: "BRA" }
router.post('/predict', (req, res) => {
  try {
    const { homeTeam, awayTeam } = req.body;
    if (!homeTeam || !awayTeam) {
      return res.status(400).json({ error: 'homeTeam and awayTeam are required' });
    }
    if (homeTeam === awayTeam) {
      return res.status(400).json({ error: 'Teams must be different' });
    }
    const result = predictor.predictMatch(homeTeam.toUpperCase(), awayTeam.toUpperCase());
    res.json(result);
  } catch (err) {
    res.status(err.message.includes('not found') ? 404 : 500).json({ error: err.message });
  }
});

module.exports = router;

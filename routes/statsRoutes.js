const express = require('express');
const { 
    totalWorkers, 
    totalVendors, 
    overview, 
    getChartData,
    getYearData,
    getRecentActivity,
    revenueStats,
    getSubscriptionStats,
    getRevenueReport
} = require('../controllers/statsController');
const { protect, adminOnly } = require('../middleware/auth');
const { dashboard } = require('../controllers/dashboardController');

const router = express.Router();

// Admin-only endpoints - requires JWT auth
router.get('/total-workers', protect, adminOnly, totalWorkers);
router.get('/total-vendors', protect, adminOnly, totalVendors);
router.get('/overview', protect, adminOnly, overview);
// Naya home dashboard — sab kuch ek call me, sirf asli numbers
router.get('/dashboard', protect, adminOnly, dashboard);
router.get('/chart-data', protect, adminOnly, getChartData);
router.get('/year-data', protect, adminOnly, getYearData);
router.get('/recent-activity', protect, adminOnly, getRecentActivity);
router.get('/revenue-stats',protect, adminOnly, revenueStats);
router.get('/revenue-stats/subscriptions', protect, adminOnly, getSubscriptionStats);
router.get('/revenue-stats/report', protect, adminOnly, getRevenueReport);

module.exports = router;

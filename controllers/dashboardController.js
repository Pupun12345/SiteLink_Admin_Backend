const mongoose = require('mongoose');
const User = require('../models/User');
const Job = require('../models/job');
const Application = require('../models/Application');

// ═══════════════════════════════════════════════════════════════════
//  DASHBOARD — admin home page ka poora data ek hi call me
// ═══════════════════════════════════════════════════════════════════
// Sirf asli numbers. Purane /stats/overview me revenue "jobs × ₹150"
// jaisa andaza tha; yahan revenue sirf asli paid payments (Razorpay,
// `payments` collection, paise me) se aata hai.
//
// Har ginti ke saath pichhle 30 din vs usse pehle ke 30 din — taaki
// admin dekh sake cheez badh rahi hai ya ghat rahi.

const DAY = 24 * 60 * 60 * 1000;
const TZ = 'Asia/Kolkata';

/// Kitne users ka plan ABHI chalu hai (user ki apni expiry se).
async function liveSubscribers(now) {
  const rows = await User.aggregate([
    { $match: { userType: { $in: ['worker', 'vendor'] }, subscriptionExpiresAt: { $gt: now } } },
    { $group: { _id: '$userType', n: { $sum: 1 } } },
  ]);
  const by = Object.fromEntries(rows.map((r) => [r._id, r.n]));
  return { worker: by.worker || 0, vendor: by.vendor || 0, total: (by.worker || 0) + (by.vendor || 0) };
}

exports.dashboard = async (req, res) => {
  try {
    const now = new Date();
    const d7 = new Date(now - 7 * DAY);
    const d30 = new Date(now - 30 * DAY);
    const d60 = new Date(now - 60 * DAY);
    const in7 = new Date(+now + 7 * DAY);

    // Chart: aaj samet pichhle 30 din, IST ke hisaab se
    const days = [];
    for (let i = 29; i >= 0; i--) {
      days.push(new Date(now - i * DAY).toLocaleDateString('en-CA', { timeZone: TZ }));
    }
    const seriesStart = new Date(`${days[0]}T00:00:00+05:30`);

    const payments = mongoose.connection.collection('payments');
    const count = (model, q) => model.countDocuments(q);
    const cur = { createdAt: { $gte: d30 } };
    const prev = { createdAt: { $gte: d60, $lt: d30 } };
    const dayKey = { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: TZ } };

    const daily = (model, match) => model.aggregate([
      { $match: { ...match, createdAt: { $gte: seriesStart } } },
      { $group: { _id: dayKey, v: { $sum: 1 } } },
    ]);
    const paidSum = async (match) => {
      const r = await payments.aggregate([
        { $match: { status: 'paid', ...match } },
        { $group: { _id: null, paise: { $sum: '$amount' }, n: { $sum: 1 } } },
      ]).toArray();
      return { amount: Math.round((r[0]?.paise || 0) / 100), count: r[0]?.n || 0 };
    };
    const top = (match, field, limit) => User.aggregate([
      { $match: { ...match, [field]: { $nin: [null, ''] } } },
      { $group: { _id: { $trim: { input: { $toString: `$${field}` } } }, n: { $sum: 1 } } },
      { $sort: { n: -1 } },
      { $limit: limit },
    ]);

    const WK = { userType: 'worker' };
    const VN = { userType: 'vendor' };
    const LIVE_JOB = { approvalStatus: 'approved', isActive: { $ne: false }, status: 'Open' };

    const [
      workers, workersVerified, workersPending, workersRejected, workersNew, workersPrev, workersNew7,
      vendors, vendorsVerified, vendorsPending, vendorsNew, vendorsPrev,
      jobsTotal, jobsLive, jobsPendingApproval, jobsNew, jobsPrev,
      appsTotal, appsNew, appsPrev, appsByStatus,
      revenueAll, revenueCur, revenuePrev,
      subs, expiringSoon,
      sWorkers, sVendors, sJobs, sApps, sRevenue,
      supply, demand, cities, education,
      qWorkers, qVendors, qJobs,
      rUsers, rJobs, rApps, rPayments,
    ] = await Promise.all([
      count(User, WK), count(User, { ...WK, verificationStatus: 'verified' }),
      count(User, { ...WK, verificationStatus: 'pending' }), count(User, { ...WK, verificationStatus: 'rejected' }),
      count(User, { ...WK, ...cur }), count(User, { ...WK, ...prev }), count(User, { ...WK, createdAt: { $gte: d7 } }),
      count(User, VN), count(User, { ...VN, verificationStatus: 'verified' }),
      count(User, { ...VN, verificationStatus: 'pending' }),
      count(User, { ...VN, ...cur }), count(User, { ...VN, ...prev }),
      count(Job, {}), count(Job, LIVE_JOB), count(Job, { approvalStatus: 'pending' }),
      count(Job, cur), count(Job, prev),
      count(Application, {}), count(Application, cur), count(Application, prev),
      Application.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
      paidSum({}), paidSum(cur), paidSum(prev),
      liveSubscribers(now),
      count(User, { subscriptionExpiresAt: { $gt: now, $lte: in7 } }),
      daily(User, WK), daily(User, VN), daily(Job, {}), daily(Application, {}),
      payments.aggregate([
        { $match: { status: 'paid', createdAt: { $gte: seriesStart } } },
        { $group: { _id: dayKey, v: { $sum: '$amount' } } },
      ]).toArray(),
      top(WK, 'primarySkill', 8),
      // Demand: live/approved jobs ke roles (purani jobs me roles nahi — title)
      Job.aggregate([
        { $match: { approvalStatus: 'approved' } },
        {
          $project: {
            roles: {
              $cond: [
                { $gt: [{ $size: { $ifNull: ['$roles', []] } }, 0] },
                '$roles',
                [{ skill: '$title', quantity: { $ifNull: ['$quantity', 1] } }],
              ],
            },
          },
        },
        { $unwind: '$roles' },
        // quantity kabhi text me save hai — number banao, na bane to 1
        {
          $group: {
            _id: { $trim: { input: { $toString: '$roles.skill' } } },
            n: { $sum: { $convert: { input: '$roles.quantity', to: 'int', onError: 1, onNull: 1 } } },
          },
        },
        { $sort: { n: -1 } },
        { $limit: 8 },
      ]),
      top(WK, 'city', 6),
      User.aggregate([{ $match: WK }, { $group: { _id: { $ifNull: ['$education', null] }, n: { $sum: 1 } } }]),
      // Kaam ki line — sabse purane pehle (jo sabse zyada der se ruke hain)
      User.find({ ...WK, verificationStatus: 'pending' }).select('name primarySkill city createdAt profileImage').sort({ createdAt: 1 }).limit(6).lean(),
      User.find({ ...VN, verificationStatus: 'pending' }).select('name companyName city createdAt').sort({ createdAt: 1 }).limit(6).lean(),
      Job.find({ approvalStatus: 'pending' }).select('title company location createdAt').sort({ createdAt: 1 }).limit(6).lean(),
      // Recent activity
      User.find({ userType: { $in: ['worker', 'vendor'] } }).select('name userType createdAt').sort({ createdAt: -1 }).limit(6).lean(),
      Job.find({}).select('title company createdAt').sort({ createdAt: -1 }).limit(6).lean(),
      Application.find({}).select('createdAt status job applicant').sort({ createdAt: -1 }).limit(6)
        .populate('job', 'title').populate('applicant', 'name').lean(),
      payments.find({ status: 'paid' }).project({ amount: 1, plan: 1, user: 1, createdAt: 1 }).sort({ createdAt: -1 }).limit(6).toArray(),
    ]);

    // Har din ka khaana (0 bhi), taaki chart me chhed na ho
    const fill = (rows, scale = 1) => {
      const m = Object.fromEntries(rows.map((r) => [r._id, r.v]));
      return days.map((d) => Math.round((m[d] || 0) / scale));
    };

    // Payment karne wale ka naam (activity feed)
    const payUserIds = rPayments.map((p) => p.user).filter(Boolean);
    const payUsers = payUserIds.length
      ? await User.find({ _id: { $in: payUserIds } }).select('name').lean()
      : [];
    const payName = Object.fromEntries(payUsers.map((u) => [String(u._id), u.name]));

    const activity = [
      ...rUsers.map((u) => ({
        kind: u.userType === 'vendor' ? 'vendor' : 'worker',
        title: u.name || 'Unnamed',
        text: `joined as ${u.userType}`,
        at: u.createdAt,
        id: u._id,
      })),
      ...rJobs.map((j) => ({
        kind: 'job',
        title: j.title || 'Job',
        text: j.company ? `posted by ${j.company}` : 'job posted',
        at: j.createdAt,
        id: j._id,
      })),
      ...rApps.map((a) => ({
        kind: 'application',
        title: a.applicant?.name || 'A worker',
        text: `applied for ${a.job?.title || 'a job'}`,
        at: a.createdAt,
        id: a._id,
      })),
      ...rPayments.map((p) => ({
        kind: 'payment',
        title: payName[String(p.user)] || 'Subscriber',
        text: `paid ₹${Math.round((p.amount || 0) / 100).toLocaleString('en-IN')}`,
        at: p.createdAt,
        id: p._id,
      })),
    ]
      .filter((a) => a.at)
      .sort((a, b) => new Date(b.at) - new Date(a.at))
      .slice(0, 12);

    const byStatus = Object.fromEntries(appsByStatus.map((s) => [s._id, s.n]));

    res.json({
      success: true,
      data: {
        generatedAt: now.toISOString(),
        workers: {
          total: workers, verified: workersVerified, pending: workersPending, rejected: workersRejected,
          new30: workersNew, prev30: workersPrev, new7: workersNew7,
        },
        vendors: {
          total: vendors, verified: vendorsVerified, pending: vendorsPending,
          new30: vendorsNew, prev30: vendorsPrev,
        },
        jobs: { total: jobsTotal, live: jobsLive, pendingApproval: jobsPendingApproval, new30: jobsNew, prev30: jobsPrev },
        applications: {
          total: appsTotal, new30: appsNew, prev30: appsPrev,
          pending: byStatus.pending || 0, shortlisted: byStatus.shortlisted || 0,
          hired: byStatus.hired || 0, rejected: byStatus.rejected || 0,
        },
        revenue: {
          total: revenueAll.amount, payments: revenueAll.count,
          last30: revenueCur.amount, prev30: revenuePrev.amount,
        },
        subscriptions: { ...subs, expiringIn7Days: expiringSoon },
        series: {
          days,
          workers: fill(sWorkers),
          vendors: fill(sVendors),
          jobs: fill(sJobs),
          applications: fill(sApps),
          revenue: fill(sRevenue, 100),
        },
        skills: {
          supply: supply.map((s) => ({ name: s._id, count: s.n })),
          demand: demand.map((s) => ({ name: s._id, count: s.n })),
        },
        cities: cities.map((c) => ({ name: c._id, count: c.n })),
        education: education.map((e) => ({ key: e._id, count: e.n })),
        queue: { workers: qWorkers, vendors: qVendors, jobs: qJobs },
        activity,
      },
    });
  } catch (error) {
    console.error('Dashboard error:', error);
    res.status(500).json({ success: false, message: 'Failed to load dashboard', error: error.message });
  }
};

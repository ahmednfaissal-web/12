require('dotenv').config();
const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET || 'super_secret_national_key_123';

// ── Database Initializations ───────────────────────────────
const identityDb = require('./service-identity/config/database');
const financeDb = require('./service-finance/config/database');
const allianceDb = require('./service-alliance/config/database');
const mobilityDb = require('./service-mobility/config/database');
const commerceDb = require('./service-commerce/config/database');

let db = {};

async function startAll() {
  db.identity = await identityDb.initDb().then(() => identityDb.getDb());
  db.finance = await financeDb.initDb().then(() => financeDb.getDb());
  db.alliance = await allianceDb.initDb().then(() => allianceDb.getDb());
  db.mobility = await mobilityDb.initDb().then(() => mobilityDb.getDb());
  db.commerce = await commerceDb.initDb().then(() => commerceDb.getDb());
  
  console.log("✅ All service databases initialized.");
  
  // ── Gateway Authentication Middleware ──────────────────────
  const authenticate = (req, res, next) => {
    // Pass-through for login/register/health endpoints
    if (req.path === '/api/auth/login' || req.path === '/api/auth/register' || req.path === '/api/health') return next();

    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.split(' ')[1];
      try {
        const decoded = jwt.verify(token, JWT_SECRET);
        req.user = decoded;
        // Inject for compatibility with old service headers
        req.headers['x-user-id'] = decoded.id;
        req.headers['x-user-role'] = decoded.role;
        return next();
      } catch(err) {
        return res.status(401).json({ error: 'Gateway token rejection: Invalid or expired.' });
      }
    }
    res.status(401).json({ error: 'Gateway token rejection: Missing token.' });
  };

  // ── Unified Routes ────────────────────────────────────────

  // Identity & Auth
  app.post('/api/auth/register', async (req, res) => {
    try {
      const { email, password, fullName, role } = req.body;
      if (!email || !password || !fullName) return res.status(400).json({ error: 'Missing fields' });
      const existing = await db.identity.get('SELECT id FROM users WHERE email = ?', [email]);
      if (existing) return res.status(400).json({ error: 'Already exists' });
      const pwdHash = bcrypt.hashSync(password, 10);
      await db.identity.run('INSERT INTO users (email, password_hash, full_name, role) VALUES (?, ?, ?, ?)', [email, pwdHash, fullName, role || 'rider']);
      const user = await db.identity.get('SELECT * FROM users WHERE email = ?', [email]);
      const token = jwt.sign({ id: user.id, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: '24h' });
      res.status(201).json({ token, user: { id: user.id, email: user.email, fullName: user.full_name, role: user.role } });
    } catch(err) { res.status(500).json({ error: 'Registration failure' }); }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const { email, password } = req.body;
      const user = await db.identity.get('SELECT * FROM users WHERE email = ?', [email]);
      if (!user || !bcrypt.compareSync(password, user.password_hash)) return res.status(401).json({ error: 'Invalid' });
      const token = jwt.sign({ id: user.id, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: '24h' });
      res.json({ token, user: { id: user.id, email: user.email, full_name: user.full_name, role: user.role, trustScore: 100 } });
    } catch(err) { res.status(500).json({ error: 'Login failure' }); }
  });

  app.get('/api/auth/profile', authenticate, async (req, res) => {
    const user = await db.identity.get('SELECT id, email, full_name, role FROM users WHERE id = ?', [req.user.id]);
    res.json({ user, trustDetails: { score: 100 } });
  });

  // Finance / Wallet
  app.get('/api/wallet/info', authenticate, async (req, res) => {
    let wallet = await db.finance.get('SELECT balance FROM wallets WHERE user_id = ?', [req.user.id]);
    if (!wallet) {
        await db.finance.run('INSERT INTO wallets (user_id, balance) VALUES (?, 0)', [req.user.id]);
        wallet = { balance: 0 };
    }
    const ledger = await db.finance.all('SELECT * FROM ledger WHERE user_id = ? ORDER BY created_at DESC', [req.user.id]);
    res.json({ balance: wallet.balance, ledger });
  });

  // Alliance / Business
  app.get('/api/business/', authenticate, async (req, res) => {
     const alliances = await db.alliance.all('SELECT * FROM alliances WHERE status = "active"');
     res.json({ alliances });
  });

  app.get('/api/business/:id/chat', authenticate, async (req, res) => {
    const messages = await db.alliance.all(`
      SELECT m.*, u.full_name as sender_name, c.name as company_name 
      FROM alliance_messages m
      LEFT JOIN users u ON m.sender_user_id = u.id
      LEFT JOIN companies c ON m.sender_company_id = c.id
      WHERE m.alliance_id = ?
      ORDER BY m.created_at ASC
    `, [req.params.id]);
    res.json({ messages });
  });

  // Mobility
  app.get('/api/mobility/routes', authenticate, async (req, res) => {
    const routes = await db.mobility.all('SELECT * FROM routes');
    const routesWithStops = await Promise.all(routes.map(async route => {
      const stops = await db.mobility.all('SELECT * FROM stops WHERE route_id = ? ORDER BY stop_order ASC', [route.id]);
      return { ...route, stops };
    }));
    res.json({ routes: routesWithStops });
  });

  app.get('/api/mobility/tickets/my', authenticate, async (req, res) => {
    const tickets = await db.mobility.all(`
      SELECT t.*, r.name as route_name
      FROM tickets t
      JOIN routes r ON t.route_id = r.id
      WHERE t.user_id = ?
      ORDER BY t.issued_at DESC
    `, [req.user.id]);
    res.json({ tickets });
  });

  // Commerce
  app.get('/api/commerce/contracts', authenticate, async (req, res) => {
    const contracts = await db.commerce.all('SELECT * FROM contracts WHERE buyer_id = ? OR seller_id = ? ORDER BY created_at DESC', [req.user.id, req.user.id]);
    res.json({ contracts });
  });

  app.get('/api/health', (req, res) => res.json({ status: 'Unified OS OK' }));

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 Unified National OS listening on port ${PORT}`);
  });
}

startAll().catch(err => console.error("Critical boot failure:", err));

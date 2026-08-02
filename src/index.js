const http = require('http');
const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');

const authRoutes = require('./routes/auth');
const roomRoutes = require('./routes/rooms');
const memberRoutes = require('./routes/members');
const expenseRoutes = require('./routes/expenses');
const settlementRoutes = require('./routes/settlements');
const noteRoutes = require('./routes/notes');
const chatRoutes = require('./routes/chat');
const chartRoutes = require('./routes/charts');
const adminRoutes = require('./routes/admin');
const { initSocket } = require('./services/socket');
const { errorHandler } = require('./middleware/errorHandler');

dotenv.config();

const app = express();
const PORT = process.env.PORT || 8900;

app.use(cors({
  origin: '*',
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.use('/api/auth', authRoutes);
app.use('/api/rooms', roomRoutes);
app.use('/api/rooms', memberRoutes);
app.use('/api/rooms', expenseRoutes);
app.use('/api/rooms', settlementRoutes);
app.use('/api/rooms', noteRoutes);
app.use('/api/rooms', chatRoutes);
app.use('/api/rooms', chartRoutes);
app.use('/api/admin', adminRoutes);

app.use(errorHandler);

const server = http.createServer(app);
initSocket(server);

server.listen(PORT, () => {
  console.log(`🚀 SplitEase backend running on http://localhost:${PORT}`);
  console.log(`🔌 Socket.IO ready for live chart updates`);
  console.log(`📊 Environment: ${process.env.NODE_ENV || 'development'}`);
});

module.exports = app;

const mongoose = require('mongoose');

let cachedPromise = null;

const connectDB = async () => {
  if (mongoose.connection.readyState === 1) {
    return true;
  }

  // Coalesce concurrent cold-start connection attempts into one handshake
  if (cachedPromise) {
    return cachedPromise;
  }

  const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/rb_payment_db';

  cachedPromise = (async () => {
    try {
      console.log('[Database] Attempting connection to MongoDB...');
      await mongoose.connect(uri, {
        maxPoolSize: Number(process.env.MONGO_MAX_POOL_SIZE) || 50,
        minPoolSize: process.env.VERCEL === '1' ? 1 : 5,
        maxIdleTimeMS: 30000,
        serverSelectionTimeoutMS: 5000,
        connectTimeoutMS: 5000,
        socketTimeoutMS: 20000,
        autoIndex: process.env.NODE_ENV !== 'production',
      });
      console.log('[Database] MongoDB connected successfully (pool ready).');
      return true;
    } catch (err) {
      console.warn(`[Database] MongoDB connection issue: ${err.message}`);
      return false;
    } finally {
      cachedPromise = null;
    }
  })();

  return cachedPromise;
};

const disconnectDB = async () => {
  cachedPromise = null;
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
};

module.exports = { connectDB, disconnectDB };

import mongoose from 'mongoose';

let connectPromise = null;

export async function connectDB() {
  if (mongoose.connection.readyState === 1) return mongoose.connection;
  if (!process.env.MONGODB_URI) {
    throw Object.assign(new Error('MONGODB_URI environment variable is not set.'), {status: 503});
  }
  if (!connectPromise) {
    connectPromise = mongoose.connect(process.env.MONGODB_URI, {serverSelectionTimeoutMS: 10000})
      .catch(err => {
        connectPromise = null;
        throw err;
      });
  }
  return connectPromise;
}

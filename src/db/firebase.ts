import { getAnalytics, isSupported } from 'firebase/analytics';
import { initializeApp } from 'firebase/app';
import { getDatabase } from 'firebase/database';

const firebaseConfig = {
  apiKey: 'AIzaSyD2Wit8g0uDaBvNRS3SI0AZ0tvM61MaSeg',
  authDomain: 'campus-guest-system.firebaseapp.com',
  databaseURL: 'https://campus-guest-system-default-rtdb.firebaseio.com',
  projectId: 'campus-guest-system',
  storageBucket: 'campus-guest-system.firebasestorage.app',
  messagingSenderId: '163960845517',
  appId: '1:163960845517:web:f5696e3b65b9143adbe584',
  measurementId: 'G-KTB19TMJZ4',
};

export const firebaseApp = initializeApp(firebaseConfig);
export const rtdb = getDatabase(firebaseApp);

export const analyticsPromise = isSupported()
  .then((supported) => (supported ? getAnalytics(firebaseApp) : null))
  .catch(() => null);

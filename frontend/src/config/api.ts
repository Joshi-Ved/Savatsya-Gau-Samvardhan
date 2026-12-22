const rawUrl = (import.meta.env.VITE_API_URL as string | undefined) || 'https://savatsya-gau-samvardhan-backend.onrender.com';
const API_BASE_URL = rawUrl.replace(/\/+$/, '');

export const API_ENDPOINTS = {
  AUTH: {
    LOGIN: `${API_BASE_URL}/api/auth/login`,
    REGISTER: `${API_BASE_URL}/api/auth/register`,
    GOOGLE: `${API_BASE_URL}/api/auth/google`,
    LOGOUT: `${API_BASE_URL}/api/auth/logout`,
    ME: `${API_BASE_URL}/api/auth/me`,
    CHECK_EMAIL: (email: string) => `${API_BASE_URL}/api/auth/check-email/${email}`,
    FORGOT_PASSWORD: `${API_BASE_URL}/api/auth/forgot-password`,
    RESET_PASSWORD: `${API_BASE_URL}/api/auth/reset-password`,
    REFRESH: `${API_BASE_URL}/api/auth/refresh`,
  },
  USER: {
    ME: `${API_BASE_URL}/api/user/me`,
    PROFILE: `${API_BASE_URL}/api/user/profile`,
    AVATAR: `${API_BASE_URL}/api/user/avatar`,
    ADDRESSES: `${API_BASE_URL}/api/user/addresses`,
    ADDRESS: (id: string) => `${API_BASE_URL}/api/user/addresses/${id}`,
    PREFERENCES: `${API_BASE_URL}/api/user/preferences`,
    CHANGE_PASSWORD: `${API_BASE_URL}/api/user/change-password`,
    TWO_FACTOR: `${API_BASE_URL}/api/user/two-factor`,
    DOWNLOAD_DATA: `${API_BASE_URL}/api/user/download-data`,
    DELETE_ACCOUNT: `${API_BASE_URL}/api/user/account`,
  },
  CART: `${API_BASE_URL}/api/user/cart`,
  ORDERS: `${API_BASE_URL}/api/orders`,
  ORDER: (id: string) => `${API_BASE_URL}/api/orders/${id}`,
  ORDER_STATUS: (id: string) => `${API_BASE_URL}/api/orders/${id}/status`,
  ORDER_PAYMENT: (id: string) => `${API_BASE_URL}/api/orders/${id}/payment`,
  ORDER_CANCEL: (id: string) => `${API_BASE_URL}/api/orders/${id}/cancel`,
  PAYMENTS: {
    CONFIG: `${API_BASE_URL}/api/payments/config`,
    RAZORPAY_CREATE: `${API_BASE_URL}/api/payments/razorpay/create`,
    RAZORPAY_VERIFY: `${API_BASE_URL}/api/payments/razorpay/verify`,
    PAYPAL_CREATE: `${API_BASE_URL}/api/payments/paypal/create`,
    PAYPAL_CAPTURE: `${API_BASE_URL}/api/payments/paypal/capture`,
    UPI_SUBMIT: `${API_BASE_URL}/api/payments/upi/submit`,
  },
  PUSH: {
    PUBLIC_KEY: `${API_BASE_URL}/api/push/public-key`,
    SUBSCRIBE: `${API_BASE_URL}/api/push/subscribe`,
    UNSUBSCRIBE: `${API_BASE_URL}/api/push/unsubscribe`,
    TEST: `${API_BASE_URL}/api/push/test`,
  },
  PRODUCTS: `${API_BASE_URL}/api/products`,
  REVIEWS: (productId: string) => `${API_BASE_URL}/api/products/${productId}/reviews`,
  ANALYTICS: {
    BASE: `${API_BASE_URL}/api/analytics`,
    TRACK: `${API_BASE_URL}/api/analytics/track`,
    DASHBOARD: `${API_BASE_URL}/api/analytics/dashboard`,
    ACTIVE_USERS: `${API_BASE_URL}/api/analytics/active-users`,
  },
  NEWSLETTER: {
    SUBSCRIBE: `${API_BASE_URL}/api/newsletter/subscribe`,
    UNSUBSCRIBE: `${API_BASE_URL}/api/newsletter/unsubscribe`,
  },
  WEBHOOKS: `${API_BASE_URL}/api/webhooks`,
  HEALTH: `${API_BASE_URL}/api/health`,
};

export default API_BASE_URL;

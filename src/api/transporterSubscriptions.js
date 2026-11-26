import apiClient from './client';

/**
 * Transporter (supply-side) plan APIs.
 *
 * Transporters buy a tier — Silver / Gold / Platinum — on a Monthly,
 * Quarterly or Yearly cycle. Coverage limits and search visibility come
 * from the purchased plan.
 */
export const transporterSubscriptionAPI = {
  // Current plan + effective coverage/visibility
  getStatus: () => apiClient.get('/transporter/subscription/status'),

  // Active plans grouped by billing cycle
  getPlans: (cycle) =>
    apiClient.get('/transporter/subscription/plans', { params: cycle ? { cycle } : {} }),

  // Effective limits of the active plan
  getCoverage: () => apiClient.get('/transporter/subscription/coverage'),

  // Razorpay flow
  createOrder: (planId) =>
    apiClient.post('/transporter/subscription/payment/order', { plan_id: planId }),
  verifyPayment: (payload) =>
    apiClient.post('/transporter/subscription/payment/verify', payload),

  // Own subscription/payment history
  getPayments: () => apiClient.get('/transporter/subscription/payments'),
};

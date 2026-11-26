import apiClient from './client';

export const transporterAPI = {
  search: (params) => apiClient.get('/transporters/search', { params }),
  // Home feed: verified transporters with an active subscription plan,
  // filtered by city and plan. Does not use a search credit.
  home: (params) => apiClient.get('/transporters/home', { params }),
  getProfile: (id) => apiClient.get(`/transporters/${id}`),
  // Spends one search credit the FIRST time only; later calls are free and
  // return the already unlocked contact details.
  unlockContact: (id) => apiClient.post(`/transporters/${id}/unlock-contact`),
  getMyProfile: () => apiClient.get('/transporter/profile'),
  updateMyProfile: (data) => apiClient.put('/transporter/profile', data),
  getMyFleet: () => apiClient.get('/transporter/fleet'),
};

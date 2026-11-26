import apiClient from './client';

export const postAPI = {
  list: (params) => apiClient.get('/posts', { params }),
  create: (data) => apiClient.post('/posts', data),
  getDetails: (id) => apiClient.get(`/posts/${id}`),
  update: (id, data) => apiClient.put(`/posts/${id}`, data),
  remove: (id) => apiClient.delete(`/posts/${id}`),
  toggleStatus: (id) => apiClient.put(`/posts/${id}/status`),
  unlockContact: (id) => apiClient.post(`/posts/${id}/unlock-contact`),
};

import apiClient from './axiosService';

const storeTokens = (accessToken, refreshToken) => {
    localStorage.setItem('access_token', accessToken);
    localStorage.setItem('refresh_token', refreshToken);
};

const logout = () => {
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
};

const setTenant = (tenant) => {
    if (!tenant?.tenantId) return;
    localStorage.setItem('tenant_id', tenant.tenantId);
    localStorage.setItem('tenant_code', tenant.tenantCode || '');
    localStorage.setItem('tenant_name', tenant.tenantName || '');
};

const getTenant = () => {
    const tenantId = localStorage.getItem('tenant_id');
    if (!tenantId) return null;
    return {
        tenantId,
        tenantCode: localStorage.getItem('tenant_code') || '',
        tenantName: localStorage.getItem('tenant_name') || ''
    };
};

const clearTenant = () => {
    localStorage.removeItem('tenant_id');
    localStorage.removeItem('tenant_code');
    localStorage.removeItem('tenant_name');
};

const getHmiUsers = async () => {
    return await apiClient.orbitApiClient.get('/hmi/api/v1/hmi-users');
};

const loginWithPin = async (username, pin) => {
    return await apiClient.orbitApiClient.post('/hmi/api/v1/pin-login', {
        username,
        pin
    });
};

const getHmiData = async (params) => {
    return await apiClient.orbitApiClient.post('/hmi/api/v1/get-hmi-data', params);
};

const searchHorizonLots = async (searchCriteria) => {
    return await apiClient.orbitApiClient.post('/horizon/api/v1/lot/search', searchCriteria);
};

const saveHmiDocMaster = async (payload) => {
    return await apiClient.orbitApiClient.post('/hmi/api/v1/doc-master', payload);
};

const getHmiDocStatuses = async (jobCards) => {
    return await apiClient.orbitApiClient.post('/hmi/api/v1/doc-master/statuses', jobCards);
};

const saveHmiDocDetail = async (payload) => {
    return await apiClient.orbitApiClient.post('/hmi/api/v1/doc-detail', payload);
};

const submitJobCard = async (payload) => {
    return await apiClient.orbitApiClient.post('/hmi/api/v1/doc-master/submit', payload);
};

export default {
    getHmiData,
    searchHorizonLots,
    saveHmiDocMaster,
    getHmiDocStatuses,
    saveHmiDocDetail,
    submitJobCard,
    getHmiUsers,
    loginWithPin,
    logout,
    storeTokens,
    setTenant,
    getTenant,
    clearTenant
};

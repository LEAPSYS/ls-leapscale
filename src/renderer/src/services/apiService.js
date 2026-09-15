import apiClient from './axiosService';

//validated

const storeTokens = (accessToken, refreshToken) => {
    localStorage.setItem('access_token', accessToken);
    localStorage.setItem('refresh_token', refreshToken);
};

const logout = () => {
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
};

const getAccessToken = () => {
    return localStorage.getItem('access_token');
};

const activateHmi = async (hwId) => {
    return await apiClient.orbitApiClient.post('/api/hmi/v1/activate-device', {
        hwId: hwId
    });
};

const getAllDeviceUsers = async (hwId) => {
    return await apiClient.orbitApiClient.post(`/api/hmi/v1/get-all-device-users`, {
        hwId: hwId
    });
};

const loginWithPin = async (hwId, username, pin) => {
    return await apiClient.orbitApiClient.post(`/api/auth/v1/login-with-pin`, {
        hwId: hwId,
        username: username,
        pin: pin
    });
};

const getDeviceSessionQr = async (hwId) => {
    return await apiClient.orbitApiClient.post(`/api/hmi/v1/generate-login-qr`, {
        hwId: hwId
    });
};

const loginWithQrSessionKey = async (deviceSessionKey) => {
    return await apiClient.orbitApiClient.post(`/api/auth/v1/login-with-qr-session-key`, {
        sessionKey: deviceSessionKey
    });
};

const getHmiData = async (params) => {
    return await apiClient.orbitApiClient.post('/api/hmi/v1/get-hmi-data', params);
};

export default {
    getHmiData,
    loginWithQrSessionKey,
    getDeviceSessionQr,
    getAllDeviceUsers,
    loginWithPin,
    logout,
    storeTokens,
    activateHmi
};

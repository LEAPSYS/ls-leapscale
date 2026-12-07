import React, { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { Button } from 'primereact/button';
import { Toolbar } from 'primereact/toolbar';
import apiService from '../services/apiService';
import Brand from '../components/Brand';
import { ScrollPanel } from 'primereact/scrollpanel';
import { Divider } from 'primereact/divider';
import { Card } from 'primereact/card';
import { Avatar } from 'primereact/avatar';
import { InputOtp } from 'primereact/inputotp';
import ArrowLeft from '../../../../resources/subdirectory_arrow_left.png';
import BackspaceIcon from '../../../../resources/backspace_black.png';
import 'primeicons/primeicons.css';

Login.propTypes = {
    onProceed: PropTypes.func.isRequired,
    onBack: PropTypes.func.isRequired,
    selectedTenant: PropTypes.object
};

export default function Login({ onProceed, onBack, selectedTenant }) {
    const [selectedUser, setSelectedUser] = useState(null);
    const [keySelected, setKeySelected] = useState(null);
    const [pin, setPin] = useState('');
    const [loginError, setLoginError] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [loadingUsers, setLoadingUsers] = useState(true);
    const [users, setUsers] = useState([]);

    const loadHmiUsers = async () => {
        setLoadingUsers(true);
        setLoginError('');
        try {
            const response = await apiService.getHmiUsers();
            if (response?.status === 200 && Array.isArray(response.data)) {
                setUsers(response.data);
            } else {
                setUsers([]);
            }
        } catch (error) {
            console.error('loadHmiUsers error', error);
            setUsers([]);
            setLoginError(error?.response?.data?.message || 'Unable to load HMI users for this tenant.');
        } finally {
            setLoadingUsers(false);
        }
    };

    useEffect(() => {
        setSelectedUser(null);
        setPin('');
        setLoginError('');
        loadHmiUsers();
    }, [selectedTenant?.tenantId]);

    const handleLogin = async (pinValue) => {
        if (!selectedUser || !pinValue || pinValue.length !== 4 || submitting) {
            return;
        }
        setSubmitting(true);
        setLoginError('');
        try {
            const response = await apiService.loginWithPin(selectedUser.username, pinValue);
            if (response?.data?.accessToken && response?.data?.refreshToken) {
                apiService.storeTokens(response.data.accessToken, response.data.refreshToken);
                await onProceed(response.data);
            } else if (response?.data?.access_token && response?.data?.refresh_token) {
                apiService.storeTokens(response.data.access_token, response.data.refresh_token);
                await onProceed(response.data);
            } else {
                setLoginError('Invalid PIN. Please try again.');
                setPin('');
            }
        } catch (error) {
            const msg = error?.response?.data?.message || 'Invalid username or 4-digit PIN.';
            setLoginError(msg);
            setPin('');
        } finally {
            setSubmitting(false);
        }
    };

    const handleSelectUser = (user) => {
        setSelectedUser(user);
        setPin('');
        setLoginError('');
        setKeySelected(null);
    };

    const handleKeypadClick = (val) => {
        if (pin.length < 4) {
            setPin((prev) => prev + val);
        }
        setKeySelected(val);
        setTimeout(() => setKeySelected(null), 150);
    };

    const handleBackspace = () => {
        setKeySelected('back');
        setPin((prev) => prev.slice(0, -1));
        setTimeout(() => setKeySelected(null), 150);
    };

    const handleClear = () => {
        setKeySelected(null);
        setPin('');
    };

    const keyPadStyle = (val) => ({
        backgroundColor: keySelected === val ? 'var(--primary-color)' : '#ffffff',
        color: keySelected === val ? '#ffffff' : '#000000',
        border: '1px solid #d1d5db',
        borderRadius: '8px',
        padding: '14px 0',
        fontSize: '1.25rem',
        fontWeight: 'bold',
        cursor: 'pointer',
        userSelect: 'none'
    });

    const getUserCardStyle = (user) => {
        if (selectedUser?.username === user.username) {
            return { backgroundColor: 'var(--primary-color)', color: 'var(--primary-color-text)', border: 'none' };
        }
        return {};
    };

    const startContent = <Brand />;
    const endContent = (
        <div className="flex align-items-center gap-2">
            {selectedTenant?.tenantName && (
                <span className="text-sm font-semibold px-2 py-1 surface-card border-round">
                    {selectedTenant.tenantName}
                </span>
            )}
            <Button label="Change Tenant" onClick={onBack} className="p-button-secondary p-2" />
        </div>
    );

    return (
        <React.Fragment>
            <header className="p-0 flex-shrink-0">
                <Toolbar
                    start={startContent}
                    end={endContent}
                    style={{ backgroundImage: 'linear-gradient(to left, var(--blue-50), var(--blue-100))' }}
                />
            </header>
            <main className="flex-1 overflow-hidden" style={{ minHeight: 0 }}>
                <div className="surface-card py-2 px-3 h-full flex flex-column">
                    <div className="flex flex-row justify-content-center gap-1 flex-1 overflow-hidden" style={{ minHeight: 0 }}>
                        <div className="w-5 overflow-y-auto flex flex-column justify-content-center align-items-center">
                            {!selectedUser ? (
                                <div className="text-center p-4 text-color-secondary">
                                    <i className="pi pi-user mb-2" style={{ fontSize: '2.5rem' }} />
                                    <p className="m-0 font-semibold">Tap a user on the right to enter PIN</p>
                                </div>
                            ) : (
                                <div className="flex flex-column align-items-center justify-content-center m-2 w-full">
                                    <div className="mb-2 text-center">
                                        <div className="text-sm text-color-secondary">Entering PIN for</div>
                                        <div className="text-lg font-bold">{selectedUser.username}</div>
                                    </div>
                                    {loginError && (
                                        <div className="mb-2 px-3 py-2 border-round bg-red-50 text-red-600 text-sm text-center">
                                            {loginError}
                                        </div>
                                    )}
                                    <InputOtp value={pin} mask readOnly onChange={(e) => setPin(e.value)} />
                                    <div className="flex flex-column gap-2 w-full mx-auto my-3" style={{ maxWidth: '240px' }}>
                                        <div className="flex flex-row gap-2 justify-content-around">
                                            <div className="flex-1 text-center" style={keyPadStyle('1')} onClick={() => handleKeypadClick('1')}>1</div>
                                            <div className="flex-1 text-center" style={keyPadStyle('2')} onClick={() => handleKeypadClick('2')}>2</div>
                                            <div className="flex-1 text-center" style={keyPadStyle('3')} onClick={() => handleKeypadClick('3')}>3</div>
                                        </div>
                                        <div className="flex flex-row gap-2 justify-content-around">
                                            <div className="flex-1 text-center" style={keyPadStyle('4')} onClick={() => handleKeypadClick('4')}>4</div>
                                            <div className="flex-1 text-center" style={keyPadStyle('5')} onClick={() => handleKeypadClick('5')}>5</div>
                                            <div className="flex-1 text-center" style={keyPadStyle('6')} onClick={() => handleKeypadClick('6')}>6</div>
                                        </div>
                                        <div className="flex flex-row gap-2 justify-content-around">
                                            <div className="flex-1 text-center" style={keyPadStyle('7')} onClick={() => handleKeypadClick('7')}>7</div>
                                            <div className="flex-1 text-center" style={keyPadStyle('8')} onClick={() => handleKeypadClick('8')}>8</div>
                                            <div className="flex-1 text-center" style={keyPadStyle('9')} onClick={() => handleKeypadClick('9')}>9</div>
                                        </div>
                                        <div className="flex flex-row gap-2 justify-content-around">
                                            <div className="flex-1 text-center" style={keyPadStyle('clear')} onClick={handleClear}>CLR</div>
                                            <div className="flex-1 text-center" style={keyPadStyle('0')} onClick={() => handleKeypadClick('0')}>0</div>
                                            <div className="flex-1 text-center" style={keyPadStyle('back')} onClick={handleBackspace}>
                                                <img src={BackspaceIcon} alt="Backspace" style={{ width: '22px', height: '22px', verticalAlign: 'middle' }} />
                                            </div>
                                        </div>
                                        <Button
                                            label={submitting ? 'Signing in...' : 'Login'}
                                            icon={<img src={ArrowLeft} alt="" style={{ width: '18px', height: '18px', marginRight: '6px' }} />}
                                            disabled={pin.length !== 4 || submitting}
                                            onClick={() => handleLogin(pin)}
                                            className="p-button-success w-full mt-1"
                                        />
                                    </div>
                                </div>
                            )}
                        </div>

                        <Divider layout="vertical" />

                        <div className="w-7 flex flex-column overflow-hidden">
                            <div className="flex justify-content-between align-items-center px-2 py-1">
                                <span className="font-semibold text-color-secondary">HMI Users</span>
                                <Button icon="pi pi-refresh" className="p-button-text p-button-sm" onClick={loadHmiUsers} />
                            </div>
                            <ScrollPanel style={{ width: '100%', height: '100%' }}>
                                <div className="flex flex-column gap-2 p-2">
                                    {loadingUsers && (
                                        <div className="text-center p-3 text-color-secondary">Loading users...</div>
                                    )}
                                    {!loadingUsers && users.length === 0 && (
                                        <div className="text-center p-3 text-color-secondary">
                                            No HMI-mapped users found for this tenant.
                                        </div>
                                    )}
                                    {!loadingUsers &&
                                        users.map((user) => (
                                            <Card
                                                key={user.username}
                                                className="cursor-pointer shadow-1"
                                                style={getUserCardStyle(user)}
                                                onClick={() => handleSelectUser(user)}
                                                pt={{ body: { className: 'p-3' }, content: { className: 'p-0' } }}
                                            >
                                                <div className="flex align-items-center gap-3">
                                                    <Avatar icon="pi pi-user" shape="circle" />
                                                    <div className="font-bold">{user.username}</div>
                                                </div>
                                            </Card>
                                        ))}
                                </div>
                            </ScrollPanel>
                        </div>
                    </div>
                </div>
            </main>
        </React.Fragment>
    );
}

import React, { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { Button } from 'primereact/button';
import { Toolbar } from 'primereact/toolbar';
import { Toast } from 'primereact/toast';
import apiService from '../services/apiService';
import Brand from '../components/Brand';
import { ScrollPanel } from 'primereact/scrollpanel';
import { Divider } from 'primereact/divider';
import { Card } from 'primereact/card';
import { Avatar } from 'primereact/avatar';
import { InputOtp } from 'primereact/inputotp';
import BackspaceIcon from '../../../../resources/backspace_black.png';
import 'primeicons/primeicons.css';

Login.propTypes = {
    onProceed: PropTypes.func.isRequired,
    onBack: PropTypes.func.isRequired,
    selectedTenant: PropTypes.object
};

export default function Login({ onProceed, onBack, selectedTenant }) {
    const toast = useRef(null);
    const [selectedUser, setSelectedUser] = useState(null);
    const [keySelected, setKeySelected] = useState(null);
    const [pin, setPin] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [loadingUsers, setLoadingUsers] = useState(true);
    const [users, setUsers] = useState([]);

    const showErrorToast = (detail) => {
        toast.current?.show({
            severity: 'error',
            summary: 'Error',
            detail,
            life: 5000
        });
    };

    const loadHmiUsers = async () => {
        setLoadingUsers(true);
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
            showErrorToast(error?.response?.data?.message || 'Unable to load HMI users for this tenant.');
        } finally {
            setLoadingUsers(false);
        }
    };

    useEffect(() => {
        setSelectedUser(null);
        setPin('');
        loadHmiUsers();
    }, [selectedTenant?.tenantId]);

    const handleLogin = async (pinValue) => {
        if (!selectedUser || !pinValue || pinValue.length !== 4 || submitting) {
            return;
        }
        setSubmitting(true);
        try {
            const response = await apiService.loginWithPin(selectedUser.username, pinValue);
            if (response?.data?.accessToken && response?.data?.refreshToken) {
                apiService.storeTokens(response.data.accessToken, response.data.refreshToken);
                await onProceed(response.data);
            } else if (response?.data?.access_token && response?.data?.refresh_token) {
                apiService.storeTokens(response.data.access_token, response.data.refresh_token);
                await onProceed(response.data);
            } else {
                showErrorToast('Invalid PIN. Please try again.');
                setPin('');
            }
        } catch (error) {
            const msg = error?.response?.data?.message || 'Invalid username or 4-digit PIN.';
            showErrorToast(msg);
            setPin('');
        } finally {
            setSubmitting(false);
        }
    };

    const handleSelectUser = (user) => {
        setSelectedUser(user);
        setPin('');
        setKeySelected(null);
    };

    const handleKeypadClick = (val) => {
        if (pin.length < 4) {
            setPin((prev) => prev + val);
        }
        setKeySelected(val);
        setTimeout(() => setKeySelected(null), 150);
    };

    const handleClear = () => {
        setKeySelected(null);
        setPin('');
    };

    const keyPadStyle = (val) => {
        const isPressed = keySelected === val;
        return {
            background: isPressed
                ? 'linear-gradient(180deg, #cbd5e1 0%, #e2e8f0 100%)'
                : 'linear-gradient(180deg, #f8fafc 0%, #cbd5e1 100%)',
            color: '#1e293b',
            border: '1px solid #94a3b8',
            borderRadius: '8px',
            padding: '14px 0',
            fontSize: '1.25rem',
            fontWeight: 'bold',
            cursor: 'pointer',
            userSelect: 'none',
            boxShadow: isPressed
                ? 'inset 0 2px 4px rgba(0, 0, 0, 0.25)'
                : '0 4px 0 #64748b, 0 5px 8px rgba(0, 0, 0, 0.2), inset 0 1px 0 rgba(255, 255, 255, 0.85)',
            transform: isPressed ? 'translateY(2px)' : 'translateY(0)',
            transition: 'transform 0.08s ease, box-shadow 0.08s ease'
        };
    };

    const getUserCardStyle = (user) => {
        const isSelected = selectedUser?.username === user.username;
        if (isSelected) {
            return {
                background: 'linear-gradient(180deg, #3b82f6 0%, #2563eb 100%)',
                color: '#ffffff',
                border: '1px solid #1d4ed8',
                borderRadius: '8px',
                boxShadow: 'inset 0 2px 4px rgba(0, 0, 0, 0.25)',
                transform: 'translateY(2px)',
                transition: 'transform 0.08s ease, box-shadow 0.08s ease'
            };
        }
        return {
            background: 'linear-gradient(180deg, #f8fafc 0%, #cbd5e1 100%)',
            color: '#1e293b',
            border: '1px solid #94a3b8',
            borderRadius: '8px',
            boxShadow: '0 4px 0 #64748b, 0 5px 8px rgba(0, 0, 0, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.85)',
            transform: 'translateY(0)',
            transition: 'transform 0.08s ease, box-shadow 0.08s ease'
        };
    };

    const startContent = <Brand />;
    const endContent = (
        <Button label="Back" onClick={onBack} className="p-button-secondary p-2" />
    );

    return (
        <React.Fragment>
            <Toast ref={toast} position="top-center" />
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
                        <div className="w-7 flex flex-column overflow-hidden">
                            <ScrollPanel style={{ width: '100%', height: '100%' }}>
                                <div className="flex flex-column gap-3 p-2">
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
                                                className="cursor-pointer"
                                                style={getUserCardStyle(user)}
                                                onClick={() => handleSelectUser(user)}
                                                pt={{ body: { className: 'p-3' }, content: { className: 'p-0' } }}
                                            >
                                                <div className="flex align-items-center justify-content-between gap-3">
                                                    <div className="flex align-items-center gap-3">
                                                        <Avatar icon="pi pi-user" shape="circle" />
                                                        <div className="font-bold">{user.username}</div>
                                                    </div>
                                                    {selectedUser?.username === user.username && (
                                                        <i
                                                            className="pi pi-check-circle"
                                                            style={{ fontSize: '1.5rem', color: '#4ade80' }}
                                                        />
                                                    )}
                                                </div>
                                            </Card>
                                        ))}
                                </div>
                            </ScrollPanel>
                        </div>

                        <Divider layout="vertical" />

                        <div className="w-5 overflow-y-auto flex flex-column justify-content-center align-items-center">
                            {!selectedUser ? (
                                <div className="text-center p-4 text-color-secondary">
                                    <i className="pi pi-user mb-2" style={{ fontSize: '2.5rem' }} />
                                    <p className="m-0 font-semibold">Tap a user on the left to enter PIN</p>
                                </div>
                            ) : (
                                <div className="flex flex-column align-items-center justify-content-center m-2 w-full">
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
                                            <div
                                                className="flex-1 text-center"
                                                style={{
                                                    ...keyPadStyle('clear'),
                                                    background: 'linear-gradient(180deg, #f87171 0%, #dc2626 100%)',
                                                    color: '#ffffff',
                                                    border: '1px solid #b91c1c',
                                                    boxShadow:
                                                        '0 4px 0 #991b1b, 0 5px 8px rgba(0, 0, 0, 0.2), inset 0 1px 0 rgba(255, 255, 255, 0.4)'
                                                }}
                                                onClick={handleClear}
                                            >
                                                <img
                                                    src={BackspaceIcon}
                                                    alt="Clear"
                                                    style={{
                                                        width: '22px',
                                                        height: '22px',
                                                        verticalAlign: 'middle',
                                                        filter: 'brightness(0) invert(1)'
                                                    }}
                                                />
                                            </div>
                                            <div className="flex-1 text-center" style={keyPadStyle('0')} onClick={() => handleKeypadClick('0')}>0</div>
                                            <div
                                                className="flex-1 text-center"
                                                style={{
                                                    ...keyPadStyle('ok'),
                                                    background:
                                                        pin.length === 4 && !submitting
                                                            ? 'linear-gradient(180deg, #4ade80 0%, #16a34a 100%)'
                                                            : 'linear-gradient(180deg, #86efac 0%, #4ade80 100%)',
                                                    color: '#ffffff',
                                                    border: '1px solid #15803d',
                                                    boxShadow:
                                                        '0 4px 0 #166534, 0 5px 8px rgba(0, 0, 0, 0.2), inset 0 1px 0 rgba(255, 255, 255, 0.4)',
                                                    cursor: pin.length === 4 && !submitting ? 'pointer' : 'not-allowed',
                                                    opacity: pin.length === 4 && !submitting ? 1 : 0.7
                                                }}
                                                onClick={() => handleLogin(pin)}
                                            >
                                                {submitting ? '...' : 'OK'}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </main>
        </React.Fragment>
    );
}

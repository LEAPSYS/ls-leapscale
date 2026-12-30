import { useEffect, useState } from 'react';
import Login from './pages/Login';
import TenantSelect from './pages/TenantSelect';
import Operation from './pages/Operation';
import JobCard from './pages/JobCard';
import WorkOrderItems from './pages/WorkOrderItems';
import WorkStation from './pages/WorkStation';
import Connect from './pages/Connect';
import Dashboard from './pages/Dashboard';
import Activation from './pages/Activation';
import StatusBar from './components/StatusBar';
import apiService from './services/apiService';

export default function App() {
    const [route, setRoute] = useState('activate'); // 'login' | 'operation' | 'workstation' | 'jobcard' | 'connect' | 'workorderitems' | 'dashboard'
    const [ports, setPorts] = useState([]);
    const [hwId, setHwId] = useState('');
    const [hwCode, setHwCode] = useState(null);
    const [selectedPort, setSelectedPort] = useState('');
    const [operation, setOperation] = useState(null);
    const [jobCard, setJobCard] = useState(null);
    const [workstation, setWorkStation] = useState(null);
    const [live, setLive] = useState('0.000');
    const [stable, setStable] = useState('0.000');
    const [portStatus, setPortStatus] = useState('disconnected');
    const [ingredients, setIngredients] = useState([]);
    const [mangingStatus, setMangingStatus] = useState(null);
    const [syncing, setSyncing] = useState(false);
    const [selectedTenant, setSelectedTenant] = useState(null);
    const [activationStatus, setActivationStatus] = useState(0);
    const [activationMessage, setActivationMessage] = useState('');
    const [activated, setActivated] = useState(false);
    const [licenseState, setLicenseState] = useState('CHECKING'); // 'CHECKING' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'ERROR'
    const [requestCode, setRequestCode] = useState('');
    const [networkConnected, setNetworkConnected] = useState(false);

    window.addEventListener('online', () => {
        console.log('Connected!');
        setNetworkConnected(true);
    });

    window.addEventListener('offline', () => {
        console.log('Disconnected!');
        setNetworkConnected(false);
    });

    const loadPorts = async () => {
        try {
            if (window.api?.listPorts) {
                const list = await window.api.listPorts();
                setPorts(list || []);
                if (list && list.length && !selectedPort) {
                    setSelectedPort(list[0]);
                }
            }
        } catch (e) {
            console.error('list ports error', e);
        }
    };

    const loadMachineId = async () => {
        try {
            const machineId = await window.api.getMachineId();
            setHwId(machineId);
        } catch (e) {
            console.error('machine id error', e);
        }
    };

    const applyApprovedLicense = (licenseStatus) => {
        setHwCode(licenseStatus?.machineId || hwId);
        setActivationStatus(1);
        setActivationMessage('Active');
        setActivated(true);
        setLicenseState('APPROVED');
    };

    const handleActivate = async () => {
        try {
            setActivationStatus(0);
            setActivationMessage('');
            setActivated(false);
            setLicenseState('CHECKING');
            setSyncing(true);

            const status = await window.api.licenseGetStatus();
            if (status?.valid) {
                applyApprovedLicense(status);
                return;
            }

            const req = await window.api.licenseRequestActivation();
            if (req?.status === 'APPROVED' && req.licenseStatus?.valid) {
                applyApprovedLicense(req.licenseStatus);
            } else if (req?.status === 'PENDING') {
                setRequestCode(req.requestCode || '');
                setLicenseState('PENDING');
                setActivationMessage('Waiting for administrator approval in Ark License Service.');
            } else if (req?.status === 'REJECTED') {
                setRequestCode(req.requestCode || '');
                setLicenseState('REJECTED');
                setActivationMessage(req.reason || 'Activation request was rejected.');
            } else {
                setLicenseState('ERROR');
                setActivationMessage(req?.reason || 'Unable to request license activation.');
            }
        } catch (err) {
            console.error('License activation error:', err);
            setActivated(false);
            setLicenseState('ERROR');
            setActivationMessage(err?.message || 'Unable to reach Ark License Service.');
        } finally {
            setSyncing(false);
        }
    };

    const handlePollLicense = async () => {
        try {
            const res = await window.api.licensePollStatus();
            if (res?.status === 'APPROVED' && res.licenseStatus?.valid) {
                applyApprovedLicense(res.licenseStatus);
            } else if (res?.status === 'REJECTED') {
                setLicenseState('REJECTED');
                setActivationMessage(res.reason || 'Activation request was rejected.');
            } else if (res?.status === 'PENDING') {
                if (res.requestCode) setRequestCode(res.requestCode);
                setLicenseState('PENDING');
            } else if (res?.status === 'NOT_FOUND') {
                await handleActivate();
            } else if (res?.status === 'ERROR') {
                setLicenseState('ERROR');
                setActivationMessage(res.reason || 'License verification failed.');
            }
        } catch (err) {
            console.warn('License poll error:', err?.message);
        }
    };

    const onProceedFromLogin = async () => {
        setRoute('operation');
    };

    const onBackFromLogin = () => {
        setRoute('tenant');
    };

    const onSelectTenant = (tenant) => {
        apiService.logout();
        apiService.setTenant(tenant);
        setSelectedTenant(tenant);
        setRoute('login');
    };

    const onBackFromConnect = async () => {
        setRoute('jobcard');
    };

    const onProceedFromActivate = () => {
        setRoute('tenant');
    };

    const onBackFromDashboard = () => {
        setRoute('workorderitems');
    };

    const handleConnect = async (portArg) => {
        const targetPort = typeof portArg === 'string' ? portArg : selectedPort;
        if (!targetPort) return;
        setSelectedPort(targetPort);
        try {
            await window.api.connectPort(targetPort);
            if (route === 'connect') {
                setRoute('workorderitems');
            }
        } catch (e) {
            console.error('connect error', e);
        }
    };

    const handleDisconnect = async () => {
        try {
            await window.api.disconnectPort();
        } catch (e) {
            console.error('disconnect error', e);
        }
        setRoute('connect');
    };

    const handleLogout = async () => {
        apiService.logout();
        setRoute('login');
    };

    const handleSelectWorkStation = async (ws) => {
        if (!ws) {
            setWorkStation(null);
            handleLogout();
            return;
        }
        setWorkStation(ws);
        setRoute('jobcard');
    };

    const handleSelectOperation = (operation) => {
        if (operation) {
            setOperation(operation);
            setRoute('workstation');
        }
    };

    const handleSelectJobCard = (selectedJobCard) => {
        if (selectedJobCard) {
            setJobCard(selectedJobCard);
            setRoute('workorderitems');
        }
    };

    const handleBackFromJobCard = () => {
        setJobCard(null);
        setRoute('workstation');
    };

    const handleBackFromWorkOrderItems = () => {
        setRoute('jobcard');
    };

    const handleSelectWorkOrderItems = (selectedJobCard) => {
        if (selectedJobCard) {
            setJobCard(selectedJobCard);
            setRoute('dashboard');
        }
    };

    const handleBackFromWorkStation = () => {
        setWorkStation(null);
        setRoute('operation');
    };

    useEffect(() => {
        (async () => {
            setActivationStatus(0);
            setActivationMessage('');
            setActivated(false);
            setNetworkConnected(navigator.onLine);
            await loadPorts();
            await loadMachineId();
            const data = await window.api.loadItems();
            if (!data.error && data?.ingredients) {
                setIngredients(data.ingredients);
            }
        })();

        if (window.api?.onLiveWeight) {
            window.api.onLiveWeight((w) => setLive(Number(w).toFixed(3)));
        }

        if (window.api?.onStableWeight) {
            window.api.onStableWeight((w) => setStable(Number(w).toFixed(3)));
        }

        if (window.api?.onPortStatus) {
            window.api.onPortStatus((status) => setPortStatus(status));
        }

        if (window.api?.onMangingStatus) {
            window.api.onMangingStatus((data) => {
                // console.log(data);
                setMangingStatus(data);
            });
        }

        if (window.api?.onLicenseStatusChanged) {
            window.api.onLicenseStatusChanged((status) => {
                if (!status?.valid) {
                    apiService.logout();
                    setActivated(false);
                    setActivationStatus(0);
                    setLicenseState('ERROR');
                    setActivationMessage(status?.reason || 'License invalidated');
                    setRoute('activate');
                }
            });
        }
    }, []);

    useEffect(() => {
        if (route === 'activate' && hwId) {
            handleActivate();
        }
    }, [route, hwId]);

    return (
        <>
            <div className="flex flex-column h-screen">
                {route === 'activate' && (
                    <Activation
                        onProceed={onProceedFromActivate}
                        isActive={activated}
                        onActivate={handleActivate}
                        onPoll={handlePollLicense}
                        licenseState={licenseState}
                        requestCode={requestCode}
                        hwId={hwId}
                        activationMessage={activationMessage}
                    />
                )}
                {route === 'tenant' && (
                    <TenantSelect
                        onSelectTenant={onSelectTenant}
                        hwId={hwId}
                    />
                )}
                {route === 'login' && (
                    <Login
                        onProceed={onProceedFromLogin}
                        onBack={onBackFromLogin}
                        selectedTenant={selectedTenant}
                    />
                )}
                {route === 'operation' && <Operation onSelect={handleSelectOperation} onLogout={handleLogout} hwId={hwId} />}
                {route === 'workstation' && <WorkStation onSelect={handleSelectWorkStation} onBack={handleBackFromWorkStation} hwId={hwId} operation={operation} />}
                {route === 'jobcard' && <JobCard operation={operation} onSelect={handleSelectJobCard} onBack={handleBackFromJobCard} workstation={workstation} hwId={hwId} />}
                {route === 'workorderitems' && <WorkOrderItems jobCard={jobCard} operation={operation} hwId={hwId} live={live} stable={stable} portStatus={portStatus} ports={ports} selectedPort={selectedPort} onSelectPort={handleConnect} onRefreshPorts={loadPorts} onSelect={handleSelectWorkOrderItems} onBack={handleBackFromWorkOrderItems} />}
                {route === 'connect' && <Connect ports={ports} selectedPort={selectedPort} onSelectPort={setSelectedPort} onConnect={handleConnect} onRefresh={loadPorts} workstation={workstation} onBack={onBackFromConnect} />}
                {route === 'dashboard' && <Dashboard live={live} stable={stable} onDisconnect={handleDisconnect} portStatus={portStatus} onBack={onBackFromDashboard} />}
                <StatusBar networkConnected={networkConnected} activationStatus={activationStatus} hwCode={hwCode} syncing={syncing}></StatusBar>
            </div>
        </>
    );
}

import React, { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { Button } from 'primereact/button';
import { ScrollPanel } from 'primereact/scrollpanel';
import { Toolbar } from 'primereact/toolbar';
import Brand from '../components/Brand';
import apiService from '../services/apiService';

JobCard.propTypes = {
    workstation: PropTypes.oneOfType([PropTypes.string, PropTypes.object]).isRequired,
    operation: PropTypes.oneOfType([PropTypes.string, PropTypes.object]).isRequired,
    onSelect: PropTypes.func.isRequired,
    onBack: PropTypes.func.isRequired,
    hwId: PropTypes.string
};

const PAGE_SIZE = 6;

const getJobCardStatusInfo = (statusCode) => {
    if (statusCode === 1) {
        return { label: 'In Progress', color: '#3b82f6' };
    }
    if (statusCode === 3) {
        return { label: 'Completed', color: 'var(--green-500)' };
    }
    return { label: 'Open', color: 'var(--surface-400)' };
};

const getOperationValue = (selectedOperation) => {
    if (typeof selectedOperation === 'string') return selectedOperation;
    return selectedOperation?.name || selectedOperation?.operationName || selectedOperation?.operationCode || '';
};

const getWorkStationName = (ws) => {
    if (typeof ws === 'string') return ws;
    return ws?.name || ws?.workstation || ws?.workstationCode || ws?.id || 'Workstation';
};

export default function JobCard({ operation, onSelect, onBack, workstation, hwId }) {
    const [selected, setSelected] = useState(null);
    const [jobCards, setJobCards] = useState([]);
    const [docStatuses, setDocStatuses] = useState({});
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [pageNum, setPageNum] = useState(0);

    useEffect(() => {
        const fetchJobCards = async () => {
            try {
                setLoading(true);
                const response = await apiService.getHmiData({
                    spRequest: {
                        paramFor: 'GET_JC_LIST',
                        param1: getOperationValue(operation),
                        param2: 'Open',
                        param3: getWorkStationName(workstation),
                        param4: String(PAGE_SIZE),
                        param5: String(pageNum),
                        param6: '',
                        param7: '',
                        param8: '',
                        param9: '',
                        param10: ''
                    },
                    hmiDeviceRequest: {
                        hwId: hwId
                    }
                });
                const data = response?.data?.data || response?.data || response;
                const list = Array.isArray(data) ? data : [];
                setJobCards(list);

                const names = list.map((jc) => (typeof jc === 'string' ? jc : jc?.name || jc?.jobCardNo || jc?.jobCardNumber || jc?.id)).filter(Boolean);
                if (names.length > 0) {
                    try {
                        const statusRes = await apiService.getHmiDocStatuses(names);
                        setDocStatuses(statusRes?.data && typeof statusRes.data === 'object' ? statusRes.data : {});
                    } catch (statusError) {
                        console.error('Error fetching job card statuses:', statusError);
                        setDocStatuses({});
                    }
                } else {
                    setDocStatuses({});
                }
            } catch (error) {
                console.error('Error fetching job cards:', error);
                setJobCards([]);
            } finally {
                setLoading(false);
            }
        };

        fetchJobCards();
    }, [operation, workstation, pageNum, hwId]);

    const handlePrevious = () => {
        setSelected(null);
        setPageNum((prev) => Math.max(prev - 1, 0));
    };
    const handleNext = () => {
        if (jobCards.length < PAGE_SIZE) return;
        setSelected(null);
        setPageNum((prev) => prev + 1);
    };

    const getJobCardName = (jobCard) => {
        if (typeof jobCard === 'string') return jobCard;
        return jobCard?.name || jobCard?.jobCardNo || jobCard?.jobCardNumber || jobCard?.id || 'Job Card';
    };

    const getJobCardDetails = (jobCard) => {
        if (typeof jobCard === 'string') return null;

        return {
            workOrder: jobCard?.work_order || '-',
            item: jobCard?.production_item || '-',
            quantity: jobCard?.for_quantity ?? '-'
        };
    };

    const getJobCardKey = (jobCard, index) => {
        if (typeof jobCard === 'string') return jobCard;
        return jobCard?.id || jobCard?._id || jobCard?.jobCardNo || jobCard?.name || index;
    };

    const getStyle = (jobCard) => {
        if (selected === jobCard) {
            return { backgroundColor: '#eff6ff', borderColor: '#3b82f6', borderStyle: 'solid', boxShadow: '0 0 0 1px #3b82f6' };
        }

        return { backgroundColor: 'var(--surface-card)', borderColor: 'var(--surface-200)', borderStyle: 'dashed', boxShadow: 'none' };
    };

    const handleContinue = async () => {
        if (!selected || saving) return;
        setSaving(true);
        try {
            const jcName = getJobCardName(selected);
            await apiService.saveHmiDocMaster({
                workOrder: selected?.work_order || '',
                jobCard: jcName,
                workStation: getWorkStationName(workstation),
                bomNo: selected?.bom_no || '',
                fgItemCode: selected?.production_item || '',
                forQuantity: selected?.for_quantity !== undefined && selected?.for_quantity !== null ? String(selected.for_quantity) : '',
                operation: getOperationValue(operation),
                status: 1,
                netWeight: selected?.net_weight !== undefined && selected?.net_weight !== null ? String(selected.net_weight) : '',
                plannedQuantity: selected?.planned_qty !== undefined && selected?.planned_qty !== null ? String(selected.planned_qty) : '',
                unitPerBox: selected?.unit_per_box !== undefined && selected?.unit_per_box !== null ? String(selected.unit_per_box) : '',
                stockUom: selected?.stock_uom || ''
            });
            setDocStatuses((prev) => ({ ...prev, [jcName]: 1 }));
            onSelect(selected);
        } catch (error) {
            console.error('Error saving HmiDocMaster:', error);
        } finally {
            setSaving(false);
        }
    };

    const endContent = (
        <React.Fragment>
            <Button label="Back" onClick={onBack} className="p-button-primary p-2 mr-1" />
            <Button label="Continue" onClick={handleContinue} disabled={!selected || saving} loading={saving} className="p-button-success p-2" />
        </React.Fragment>
    );

    return (
        <React.Fragment>
            <header className="p-0 flex-shrink-0">
                <Toolbar start={<Brand />} end={endContent} style={{ backgroundImage: 'linear-gradient(to left, var(--blue-50), var(--blue-100))' }} />
            </header>
            <main className="flex-1 overflow-hidden" style={{ minHeight: 0 }}>
                <ScrollPanel style={{ width: '100%', height: '100%' }}>
                    <div className="surface-card py-2 px-3 ">
                        <div className="flex align-items-center justify-content-between">
                            <h3 className="my-1">Choose Job Card</h3>
                            <div>
                                <Button icon="pi pi-chevron-left" onClick={handlePrevious} disabled={pageNum === 0 || loading} className="p-button-outlined p-2 mr-2" />
                                <Button icon="pi pi-chevron-right" iconPos="right" onClick={handleNext} disabled={jobCards.length < PAGE_SIZE || loading} className="p-button-outlined p-2" />
                            </div>
                        </div>
                        {loading ? (
                            <p className="p-4">Loading job cards...</p>
                        ) : jobCards.length === 0 ? (
                            <p className="p-4">No open job cards available.</p>
                        ) : (
                            <div className="grid p-2">
                                {jobCards.map((jobCard, index) => {
                                    const details = getJobCardDetails(jobCard);
                                    const jcName = getJobCardName(jobCard);
                                    const statusInfo = getJobCardStatusInfo(docStatuses[jcName]);
                                    return (
                                        <div className="col-12 md:col-6 lg:col-4" key={getJobCardKey(jobCard, index)}>
                                            <div style={{ ...getStyle(jobCard), borderWidth: '3px', transition: 'all 0.15s ease' }} className="border-round-lg p-2 cursor-pointer" onClick={() => setSelected(jobCard)} role="button" tabIndex={0}>
                                                <div className="flex align-items-start justify-content-between mb-1">
                                                    <div className="flex align-items-center gap-2">
                                                        <span className="flex align-items-center justify-content-center border-round-md" style={{ width: '28px', height: '28px', backgroundColor: '#e0e7ff', color: '#4f46e5' }}>
                                                            <i className="pi pi-clipboard text-sm" />
                                                        </span>
                                                        <span className="text-xs font-medium text-color-secondary uppercase">Job Card</span>
                                                    </div>
                                                    <div className="flex align-items-center gap-1">
                                                        <i className="pi pi-circle-fill" aria-label={statusInfo.label} style={{ color: statusInfo.color, fontSize: '0.75rem' }} />
                                                        <span className="text-xs font-medium text-color-secondary uppercase">{statusInfo.label}</span>
                                                    </div>
                                                </div>
                                                <div className="text-lg font-bold mb-1">{jcName}</div>
                                                {details && (
                                                    <React.Fragment>
                                                        <div className="mb-1">
                                                            <div className="text-xs text-color-secondary uppercase mb-0">Work Order</div>
                                                            <div className="font-semibold">{details.workOrder}</div>
                                                        </div>
                                                        <div className="flex align-items-center justify-content-between pt-1" style={{ borderTop: '1px solid var(--surface-200)' }}>
                                                            <div className="flex align-items-center gap-2">
                                                                <span className="flex align-items-center justify-content-center border-round-md" style={{ width: '24px', height: '24px', backgroundColor: '#dcfce7', color: '#16a34a' }}>
                                                                    <i className="pi pi-box text-xs" />
                                                                </span>
                                                                <div>
                                                                    <div className="text-xs text-color-secondary uppercase">Item</div>
                                                                    <div className="font-semibold">{details.item}</div>
                                                                </div>
                                                            </div>
                                                            <div className="text-right">
                                                                <div className="text-xs text-color-secondary uppercase">Qty</div>
                                                                <div className="font-semibold">{details.quantity}</div>
                                                            </div>
                                                        </div>
                                                    </React.Fragment>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </ScrollPanel>
            </main>
        </React.Fragment>
    );
}

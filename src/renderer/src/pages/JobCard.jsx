import React, { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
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

const SEMANTIC_SYNONYMS = {
    done: ['completed'],
    finished: ['completed'],
    complete: ['completed'],
    wip: ['in progress'],
    active: ['in progress'],
    started: ['in progress'],
    running: ['in progress'],
    pending: ['open'],
    todo: ['open'],
    new: ['open']
};

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const fuzzySubsequenceScore = (text, term) => {
    if (!text || !term || term.length < 2) return 0;
    let tIdx = 0;
    let consecutive = 0;
    let maxConsecutive = 0;
    for (let i = 0; i < text.length && tIdx < term.length; i += 1) {
        if (text[i] === term[tIdx]) {
            tIdx += 1;
            consecutive += 1;
            if (consecutive > maxConsecutive) maxConsecutive = consecutive;
        } else {
            consecutive = 0;
        }
    }
    if (tIdx < term.length) return 0;
    return (term.length / text.length) * 0.5 + (maxConsecutive / term.length) * 0.5;
};

const scoreJobCardMatch = (fields, rawQuery) => {
    const query = rawQuery.trim().toLowerCase();
    if (!query) return 1;

    const normalizedFields = fields.filter(Boolean).map((val) => String(val).toLowerCase());
    if (normalizedFields.length === 0) return 0;

    // 1. Whole-word match (highest priority)
    const wholeWordRegex = new RegExp(`\\b${escapeRegExp(query)}\\b`, 'i');
    if (normalizedFields.some((f) => wholeWordRegex.test(f))) {
        return 3.0;
    }

    // 2. Text substring match
    if (normalizedFields.some((f) => f.includes(query))) {
        return 2.0;
    }

    // 3. Semantic: multi-token + synonym + fuzzy similarity scoring
    const tokens = query.split(/\s+/).filter(Boolean);
    const combined = normalizedFields.join(' ');
    let totalScore = 0;

    for (const token of tokens) {
        const variants = [token, ...(SEMANTIC_SYNONYMS[token] || [])];
        let bestTokenScore = 0;

        for (const variant of variants) {
            const wordRegex = new RegExp(`\\b${escapeRegExp(variant)}\\b`, 'i');
            if (normalizedFields.some((f) => wordRegex.test(f))) {
                bestTokenScore = Math.max(bestTokenScore, 1.0);
            } else if (combined.includes(variant)) {
                bestTokenScore = Math.max(bestTokenScore, 0.8);
            } else {
                for (const field of normalizedFields) {
                    const sim = fuzzySubsequenceScore(field, variant);
                    if (sim >= 0.45) {
                        bestTokenScore = Math.max(bestTokenScore, sim * 0.7);
                    }
                }
            }
        }

        if (bestTokenScore === 0) return 0;
        totalScore += bestTokenScore;
    }

    return totalScore / tokens.length;
};

const getJobCardStatusInfo = (statusCode) => {
    const code = Number(statusCode);
    if (code === 1) {
        return { label: 'In Progress', color: '#3b82f6' };
    }
    if (code === 3) {
        return { label: 'Completed', color: 'var(--green-500)' };
    }
    return { label: 'Open', color: 'var(--surface-400)' };
};

const lookupJobCardStatus = (docStatuses, jcName, jobCard) => {
    if (!docStatuses || typeof docStatuses !== 'object') return undefined;
    if (docStatuses[jcName] !== undefined) return docStatuses[jcName];
    const normalizedTarget = String(jcName || '').trim().toLowerCase();
    if (normalizedTarget) {
        const matched = Object.entries(docStatuses).find(([k]) => String(k).trim().toLowerCase() === normalizedTarget);
        if (matched) return matched[1];
    }
    if (typeof jobCard === 'object' && jobCard !== null) {
        const candidates = [jobCard.name, jobCard.jobCardNo, jobCard.jobCardNumber, jobCard.id].filter(Boolean);
        for (const candidate of candidates) {
            if (docStatuses[candidate] !== undefined) return docStatuses[candidate];
        }
    }
    return undefined;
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
    const [allJobCards, setAllJobCards] = useState(null);
    const [searchLoading, setSearchLoading] = useState(false);
    const [docStatuses, setDocStatuses] = useState({});
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [pageNum, setPageNum] = useState(0);
    const [searchPageNum, setSearchPageNum] = useState(0);
    const [searchQuery, setSearchQuery] = useState('');

    const isSearching = searchQuery.trim().length > 0;

    useEffect(() => {
        setAllJobCards(null);
    }, [operation, workstation, hwId]);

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
                        const statusMap = statusRes?.data?.data && typeof statusRes.data.data === 'object' ? statusRes.data.data : statusRes?.data;
                        if (statusMap && typeof statusMap === 'object') {
                            setDocStatuses((prev) => ({ ...prev, ...statusMap }));
                        }
                    } catch (statusError) {
                        console.error('Error fetching job card statuses:', statusError);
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

    useEffect(() => {
        if (!isSearching || allJobCards !== null) return;

        let cancelled = false;
        const fetchAllForSearch = async () => {
            try {
                setSearchLoading(true);
                const batchSize = 50;
                const collected = [];
                for (let p = 0; ; p += 1) {
                    const response = await apiService.getHmiData({
                        spRequest: {
                            paramFor: 'GET_JC_LIST',
                            param1: getOperationValue(operation),
                            param2: 'Open',
                            param3: getWorkStationName(workstation),
                            param4: String(batchSize),
                            param5: String(p),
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
                    collected.push(...list);
                    if (list.length < batchSize) break;
                }
                if (cancelled) return;

                const names = collected.map((jc) => (typeof jc === 'string' ? jc : jc?.name || jc?.jobCardNo || jc?.jobCardNumber || jc?.id)).filter(Boolean);
                if (names.length > 0) {
                    try {
                        const statusRes = await apiService.getHmiDocStatuses(names);
                        const statusMap = statusRes?.data?.data && typeof statusRes.data.data === 'object' ? statusRes.data.data : statusRes?.data;
                        if (!cancelled && statusMap && typeof statusMap === 'object') {
                            setDocStatuses((prev) => ({ ...prev, ...statusMap }));
                        }
                    } catch (statusError) {
                        console.error('Error fetching job card statuses for search:', statusError);
                    }
                }
                if (!cancelled) {
                    setAllJobCards(collected);
                }
            } catch (error) {
                console.error('Error fetching all job cards for search:', error);
                if (!cancelled) setAllJobCards([]);
            } finally {
                if (!cancelled) setSearchLoading(false);
            }
        };

        fetchAllForSearch();
        return () => {
            cancelled = true;
        };
    }, [isSearching, allJobCards, operation, workstation, hwId]);

    const handlePrevious = () => {
        setSelected(null);
        if (isSearching) {
            setSearchPageNum((prev) => Math.max(prev - 1, 0));
        } else {
            setPageNum((prev) => Math.max(prev - 1, 0));
        }
    };
    const handleNext = () => {
        setSelected(null);
        if (isSearching) {
            const maxPage = Math.max(0, Math.ceil(filteredJobCards.length / PAGE_SIZE) - 1);
            setSearchPageNum((prev) => Math.min(prev + 1, maxPage));
        } else {
            if (jobCards.length < PAGE_SIZE) return;
            setPageNum((prev) => prev + 1);
        }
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
                employeeId: 'HR-EMP-00001',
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

    const filteredJobCards = React.useMemo(() => {
        if (!isSearching) return jobCards;

        const sourceList = Array.isArray(allJobCards) ? allJobCards : jobCards;
        const scored = sourceList
            .map((jobCard) => {
                const details = getJobCardDetails(jobCard);
                const jcName = getJobCardName(jobCard);
                const statusInfo = getJobCardStatusInfo(lookupJobCardStatus(docStatuses, jcName, jobCard));
                const score = scoreJobCardMatch(
                    [details?.workOrder, jcName, details?.item, statusInfo.label],
                    searchQuery
                );
                return { jobCard, score };
            })
            .filter((entry) => entry.score > 0);

        scored.sort((a, b) => b.score - a.score);

        return scored.map((entry) => entry.jobCard);
    }, [isSearching, allJobCards, jobCards, docStatuses, searchQuery]);

    const displayedJobCards = React.useMemo(() => {
        if (!isSearching) return filteredJobCards;
        const start = searchPageNum * PAGE_SIZE;
        return filteredJobCards.slice(start, start + PAGE_SIZE);
    }, [isSearching, filteredJobCards, searchPageNum]);

    const activePageNum = isSearching ? searchPageNum : pageNum;
    const isNextDisabled = isSearching
        ? (searchPageNum + 1) * PAGE_SIZE >= filteredJobCards.length || searchLoading
        : jobCards.length < PAGE_SIZE || loading;
    const isListLoading = isSearching ? searchLoading && allJobCards === null : loading;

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
                        <div className="flex align-items-center justify-content-between gap-2 flex-wrap">
                            <div className="flex align-items-center gap-2 flex-wrap">
                                <h3 className="my-1 mr-2">Choose Job Card</h3>
                                <span className="flex align-items-center gap-1">
                                    <InputText
                                        value={searchQuery}
                                        onChange={(e) => {
                                            setSearchQuery(e.target.value);
                                            setSearchPageNum(0);
                                        }}
                                        placeholder="Search"
                                        className="p-inputtext-sm"
                                        style={{ width: '240px' }}
                                    />
                                    {searchQuery && (
                                        <Button
                                            icon="pi pi-times"
                                            text
                                            rounded
                                            severity="secondary"
                                            size="small"
                                            aria-label="Clear search"
                                            onClick={() => {
                                                setSearchQuery('');
                                                setSearchPageNum(0);
                                            }}
                                        />
                                    )}
                                </span>
                            </div>
                            <div>
                                <Button icon="pi pi-chevron-left" onClick={handlePrevious} disabled={activePageNum === 0 || isListLoading} className="p-button-outlined p-2 mr-2" />
                                <Button icon="pi pi-chevron-right" iconPos="right" onClick={handleNext} disabled={isNextDisabled} className="p-button-outlined p-2" />
                            </div>
                        </div>
                        {isListLoading ? (
                            <p className="p-4">Loading job cards...</p>
                        ) : displayedJobCards.length === 0 ? (
                            <p className="p-4">{jobCards.length === 0 && !isSearching ? 'No open job cards available.' : 'No matching work orders found.'}</p>
                        ) : (
                            <div className="grid p-2">
                                {displayedJobCards.map((jobCard, index) => {
                                    const details = getJobCardDetails(jobCard);
                                    const jcName = getJobCardName(jobCard);
                                    const statusInfo = getJobCardStatusInfo(lookupJobCardStatus(docStatuses, jcName, jobCard));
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

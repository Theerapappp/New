import React from 'react';
import { useScholarship } from '../../context/ScholarshipContext';

export const ScholarshipDetailModal: React.FC = () => {
  const { 
    isDetailModalOpen, 
    selectedScholarshipForDetail, 
    closeScholarshipDetail, 
    openApplicationModal 
  } = useScholarship();

  if (!isDetailModalOpen || !selectedScholarshipForDetail) return null;

  const sch = selectedScholarshipForDetail;
  const isClosed = sch.status === 'closed';

  const handleApply = () => {
    if (isClosed) return;
    closeScholarshipDetail();
    openApplicationModal(sch.id);
  };

  return (
    <div
      className="modal-backdrop open"
    >
      <div className="modal-card">
        <div className="modal-header">
          <h3>{sch.title}</h3>
          <button
            type="button"
            className="modal-close-btn"
            onClick={closeScholarshipDetail}
            aria-label="ปิดหน้าต่าง"
          >
            &times;
          </button>
        </div>

        <div className="modal-body" style={{ padding: sch.pdfUrl ? 12 : undefined }}>
          {sch.pdfUrl ? (
            <iframe
              src={`${sch.pdfUrl}#toolbar=0`}
              title={sch.pdfName || sch.title}
              style={{
                width: '100%',
                height: '65vh',
                minHeight: 420,
                border: '1px solid var(--border-light)',
                borderRadius: 12,
                display: 'block'
              }}
            />
          ) : (
            <p style={{ margin: 0, color: 'var(--text-muted)', textAlign: 'center' }}>
              ทุนนี้ยังไม่มีไฟล์ PDF ประกาศทุน
            </p>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-primary" onClick={handleApply} disabled={isClosed}>
            {sch.statusReason === 'not_started' ? 'ยังไม่ถึงวันเปิดรับสมัคร' : isClosed ? 'ปิดรับสมัครแล้ว' : 'สมัครทุนนี้'}
          </button>
        </div>
      </div>
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { ScholarshipCard } from './ScholarshipCard';
import { useScholarship } from '../../context/ScholarshipContext';


export const ScholarshipDirectory: React.FC = () => {
  const { scholarships } = useScholarship();
  const [searchQuery, setSearchQuery] = useState('');
  const [showAllInternal, setShowAllInternal] = useState(false);
  const [showAllExternal, setShowAllExternal] = useState(false);
  const normalizedQuery = searchQuery.trim().toLocaleLowerCase();

  // แสดงทุนทั้งหมด รวมทุนที่นักศึกษาสมัครไปแล้ว (การ์ดจะขึ้นป้าย "สมัครแล้ว" และสถานะแทนปุ่มสมัคร)
  // ทุนที่อาจารย์กดซ่อน ไม่แสดงให้นักศึกษาเห็น
  const visibleScholarships = scholarships.filter(s => {
    if (s.isHidden) return false;
    if (!normalizedQuery) return true;

    const searchableText = [
      s.title,
      s.scopeName,
      s.categoryName,
      s.amount,
      s.academicYear,
      s.term,
      s.deadline,
      s.description,
      s.fundingSource,
      ...s.targetYears,
      ...s.targetMajors,
      ...s.requirements,
      ...s.documents,
    ].join(' ').toLocaleLowerCase();

    return searchableText.includes(normalizedQuery);
  });

  // แยกทุนออกเป็น 2 ส่วนชัดเจน: ทุนภายใน vs ทุนภายนอก
  const internalScholarships = useMemo(() => {
    return visibleScholarships.filter(s => s.scope === 'internal');
  }, [visibleScholarships]);

  const externalScholarships = useMemo(() => {
    return visibleScholarships.filter(s => s.scope === 'external');
  }, [visibleScholarships]);
  const displayedInternalScholarships = normalizedQuery || showAllInternal ? internalScholarships : internalScholarships.slice(0, 3);
  const displayedExternalScholarships = normalizedQuery || showAllExternal ? externalScholarships : externalScholarships.slice(0, 3);

  return (
    <section className="section scholarship-section-minimal" id="scholarships">
      <div className="container" style={{ maxWidth: '1024px' }}>
        {/* Section Header */}
        <div className="section-header">
          <span className="section-tag-minimal">Scholarship Directory</span>
          <h2 className="section-title">ทุนการศึกษา</h2>
        </div>

        <label className="directory-search">
          <Search size={18} aria-hidden="true" />
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="ค้นหาชื่อทุน รายละเอียด หรือสาขาวิชา..."
            aria-label="ค้นหาทุนการศึกษา"
          />
        </label>

        {/* ส่วนที่ 1: ทุนภายใน */}
        {internalScholarships.length > 0 && (
          <div className="scholarship-scope-group" id="internal-scholarships">
            <div className="scope-group-header">
              <div className="scope-badge-pill internal">
                <span>ทุนภายใน</span>
                <span className="scope-count">{internalScholarships.length} ทุน</span>
              </div>
            </div>
            <div className="scholarship-grid">
              {displayedInternalScholarships.map(sch => (
                <ScholarshipCard key={sch.id} scholarship={sch} />
              ))}
            </div>
            {internalScholarships.length > 3 && (
              <button
                type="button"
                className="section-view-more"
                aria-expanded={showAllInternal}
                onClick={() => setShowAllInternal(showAll => !showAll)}
              >
                {showAllInternal ? 'ย่อรายการ' : 'ดูเพิ่มเติม'}
              </button>
            )}
          </div>
        )}

        {/* ส่วนที่ 2: ทุนภายนอก */}
        {externalScholarships.length > 0 && (
          <div className="scholarship-scope-group" id="external-scholarships" style={{ marginTop: 44 }}>
            <div className="scope-group-header">
              <div className="scope-badge-pill external">
                <span>ทุนภายนอก</span>
                <span className="scope-count">{externalScholarships.length} ทุน</span>
              </div>
            </div>
            <div className="scholarship-grid">
              {displayedExternalScholarships.map(sch => (
                <ScholarshipCard key={sch.id} scholarship={sch} />
              ))}
            </div>
            {externalScholarships.length > 3 && (
              <button
                type="button"
                className="section-view-more"
                aria-expanded={showAllExternal}
                onClick={() => setShowAllExternal(showAll => !showAll)}
              >
                {showAllExternal ? 'ย่อรายการ' : 'ดูเพิ่มเติม'}
              </button>
            )}
          </div>
        )}

        {normalizedQuery && visibleScholarships.length === 0 && (
          <p className="directory-search-empty" role="status">
            ไม่พบทุนการศึกษาที่ตรงกับ “{searchQuery.trim()}”
          </p>
        )}

      </div>
    </section>
  );
};

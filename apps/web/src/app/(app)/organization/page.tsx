'use client';

import { PageHeader } from '@/components/common/page-header';
import { BrandsSection } from './brands-section';
import { RegionsSection } from './regions-section';
import { TeamsSection } from './teams-section';

/** 組織設定（總部）：品牌、區域與縣市區、老師團隊。分校的品牌與縣市區在「分校」頁設定。 */
export default function OrganizationPage() {
  return (
    <>
      <PageHeader
        title="組織"
        description="品牌、區域與縣市區、老師團隊。分校歸屬的品牌與縣市區在「分校」頁設定；區主任負責的分校在「使用者」頁指派。"
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <BrandsSection />
        <RegionsSection />
      </div>
      <div className="mt-6">
        <TeamsSection />
      </div>
    </>
  );
}

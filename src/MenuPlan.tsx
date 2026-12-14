
import { useEffect, useMemo, useState } from 'react';
import './MenuPlan.css';

const API = 'https://atyieh-food-api-v2.weblines.ir';

type MealType = 'lunch' | 'lunch_type_2' | 'dinner';

type Project = {
  id: number;
  project_code: string;
  project_name: string;
};

type Center = {
  id: number;
  project_id: number;
  center_code: string;
  center_name: string;
  is_active: boolean;
};

type Food = {
  id: number;
  food_code: string;
  food_name: string;
  is_active: boolean;
};

type FoodOption = {
  foodId: number | '';
  forecastPortions: number;
  mealType: MealType;
};

type PlanDay = {
  day: number;
  date: string;
  options: FoodOption[];
};

type Correction = {
  id: number;
  status: 'pending' | 'approved' | 'rejected' | 'completed';
  reason: string;
  requested_by: string;
  requested_at: string;
  approved_by?: string;
  approved_at?: string;
  rejected_by?: string;
  rejected_at?: string;
};

type Revision = {
  id: number;
  revision_no: number;
  finalized_by: string;
  reason: string;
  requested_by?: string;
  approved_by?: string;
  created_at: string;
};

type MenuPlan = {
  id: number;
  version: number;
  status: 'draft' | 'finalized';
};

const monthNames = [
  'فروردین', 'اردیبهشت', 'خرداد', 'تیر',
  'مرداد', 'شهریور', 'مهر', 'آبان',
  'آذر', 'دی', 'بهمن', 'اسفند',
];

const currentPersianDate = () => {
  const parts = new Intl.DateTimeFormat('en-US-u-ca-persian', {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(new Date());

  const get = (key: string) =>
    Number(parts.find((p) => p.type === key)?.value);

  return {
    year: get('year'),
    month: get('month'),
  };
};

function getPersianParts(date: Date) {
  const parts = new Intl.DateTimeFormat('en-US-u-ca-persian', {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    timeZone: 'UTC',
  }).formatToParts(date);

  const get = (key: string) =>
    Number(parts.find((p) => p.type === key)?.value);

  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
  };
}

function getMonthDates(year: number, month: number): string[] {
  const dates: string[] = [];

  const start = Date.UTC(year + 621, 0, 1, 12);
  const end = Date.UTC(year + 622, 11, 31, 12);

  for (let time = start; time <= end; time += 86400000) {
    const date = new Date(time);
    const p = getPersianParts(date);

    if (p.year === year && p.month === month) {
      dates.push(date.toISOString().slice(0, 10));
    }
  }

  return dates;
}

function createEmptyDays(year: number, month: number): PlanDay[] {
  return getMonthDates(year, month).map((date, index) => ({
    day: index + 1,
    date,
    options: [
      {
        foodId: '',
        forecastPortions: 0,
        mealType: 'lunch',
      },
      {
        foodId: '',
        forecastPortions: 0,
        mealType: 'lunch_type_2',
      },
    ],
  }));
}

async function apiRequest(path: string, options?: RequestInit) {
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok || data.status === 'error') {
    throw new Error(
      data.message || `خطای ارتباط با سرور (${response.status})`,
    );
  }

  return data;
}

function formatNumber(value: number) {
  return new Intl.NumberFormat('fa-IR').format(value);
}

function toFaDate(value?: string) {
  if (!value) return '—';

  return new Date(value).toLocaleString('fa-IR');
}

function normalizePlan(plan: any): MenuPlan | null {
  if (!plan) return null;

  return {
    ...plan,
    id: Number(plan.id),
    version: Number(plan.version),
  };
}

function normalizeCorrection(correction: any): Correction | null {
  if (!correction) return null;

  return {
    ...correction,
    id: Number(correction.id),
  };
}

function normalizeRevisions(revisions: any[]): Revision[] {
  return (revisions || []).map((revision: any) => ({
    ...revision,
    id: Number(revision.id),
    revision_no: Number(revision.revision_no),
  }));
}

function mapPlanDays(
  year: number,
  month: number,
  items: any[],
): PlanDay[] {
  const emptyDays = createEmptyDays(year, month);

  return emptyDays.map((day) => {
    const dayItems = (items || []).filter(
      (item: any) => String(item.plan_date).slice(0, 10) === day.date,
    );

    const options = [...day.options];

    dayItems.forEach((item: any) => {
      const index = Number(item.slot_no) - 1;

      if (index >= 0 && index <= 1) {
        options[index] = {
          foodId: Number(item.food_id),
          forecastPortions: Number(item.planned_portions),
          mealType: item.meal_type as MealType,
        };
      }
    });

    return { ...day, options };
  });
}

// تبدیل پاسخ API پروژه‌ها به ساختار استاندارد
function normalizeProjects(projects: any[]): Project[] {
  return (projects || [])
    .map((project: any) => ({
      ...project,
      id: Number(project.id),
    }))
    .filter((project: Project) =>
      Number.isFinite(project.id) && project.id > 0,
    );
}

// تبدیل پاسخ API مراکز به ساختار استاندارد
function normalizeCenters(centers: any[]): Center[] {
  return (centers || [])
    .map((center: any) => ({
      ...center,
      id: Number(center.id),
      project_id: Number(center.project_id),
      is_active: center.is_active === true ||
        center.is_active === 'true',
    }))
    .filter((center: Center) =>
      Number.isFinite(center.id) &&
      Number.isFinite(center.project_id) &&
      center.is_active,
    );
}

export default function MenuPlan() {
  const currentDate = useMemo(() => currentPersianDate(), []);

  const [projects, setProjects] = useState<Project[]>([]);
  const [centers, setCenters] = useState<Center[]>([]);
  const [foods, setFoods] = useState<Food[]>([]);

  const [selectedProjectId, setSelectedProjectId] = useState<number | ''>('');
  const [selectedCenterId, setSelectedCenterId] = useState<number | ''>('');

  const [selectedYear, setSelectedYear] = useState(currentDate.year);
  const [selectedMonth, setSelectedMonth] = useState(currentDate.month);

  const [days, setDays] = useState<PlanDay[]>(() =>
    createEmptyDays(currentDate.year, currentDate.month),
  );

  const [plan, setPlan] = useState<MenuPlan | null>(null);
  const [correction, setCorrection] = useState<Correction | null>(null);
  const [revisions, setRevisions] = useState<Revision[]>([]);

  const [requestReason, setRequestReason] = useState('');
  const [requesterName, setRequesterName] = useState('');
  const [managerName, setManagerName] = useState('');
  const [finalizerName, setFinalizerName] = useState('');

  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const selectedProject = projects.find(
    (p) => p.id === selectedProjectId,
  );

  const selectedCenter = centers.find(
    (c) =>
      c.id === selectedCenterId &&
      c.project_id === selectedProjectId &&
      c.is_active,
  );

  // فقط مراکز فعال پروژه انتخاب‌شده
  const projectCenters = useMemo(
    () =>
      centers.filter(
        (center) =>
          center.is_active &&
          center.project_id === selectedProjectId,
      ),
    [centers, selectedProjectId],
  );

  const projectFoods = useMemo(
    () => foods.filter((food) => food.is_active),
    [foods],
  );

  const isCorrectionEditing = correction?.status === 'approved';

  const isLocked =
    plan?.status === 'finalized' && !isCorrectionEditing;

  // ==========================================
  // دریافت پروژه‌ها و فیلتر پروژه‌های دارای مرکز فعال
  // ==========================================
  useEffect(() => {
    let cancelled = false;

    async function loadProjects() {
      try {
        setMessage('');

        const data = await apiRequest('/api/projects');

        if (cancelled) return;

        const allProjects = normalizeProjects(data.projects || []);

        // برای هر پروژه، مراکز فعال آن جداگانه بررسی می‌شود.
        const projectChecks = await Promise.allSettled(
          allProjects.map(async (project) => {
            const centerData = await apiRequest(
              `/api/projects/${project.id}/centers`,
            );

            const activeCenters = normalizeCenters(
              centerData.centers || [],
            );

            return {
              project,
              hasActiveCenter: activeCenters.some(
                (center) => center.project_id === project.id,
              ),
            };
          }),
        );

        if (cancelled) return;

        const projectsWithCenters = projectChecks
          .filter(
            (
              result,
            ): result is PromiseFulfilledResult<{
              project: Project;
              hasActiveCenter: boolean;
            }> => result.status === 'fulfilled',
          )
          .filter((result) => result.value.hasActiveCenter)
          .map((result) => result.value.project);

        setProjects(projectsWithCenters);

        if (projectsWithCenters.length > 0) {
          setSelectedProjectId((previous) =>
            previous &&
            projectsWithCenters.some(
              (project) => project.id === previous,
            )
              ? previous
              : projectsWithCenters[0].id,
          );
        } else {
          setSelectedProjectId('');
          setSelectedCenterId('');
          setCenters([]);
          setFoods([]);
          setMessage(
            'هیچ پروژه‌ای با مرکز طبخ فعال پیدا نشد.',
          );
        }

        // اگر دریافت مراکز بعضی پروژه‌ها ناموفق باشد،
        // سایر پروژه‌های دارای مرکز همچنان نمایش داده می‌شوند.
        if (
          projectChecks.some(
            (result) => result.status === 'rejected',
          )
        ) {
          console.warn(
            'بررسی مراکز بعضی پروژه‌ها ناموفق بود.',
          );
        }
      } catch (error) {
        if (!cancelled) {
          setMessage(
            error instanceof Error
              ? error.message
              : 'دریافت پروژه‌ها ناموفق بود.',
          );
        }
      }
    }

    loadProjects();

    return () => {
      cancelled = true;
    };
  }, []);

  // ==========================================
  // دریافت مراکز پروژه انتخاب‌شده
  // ==========================================
  useEffect(() => {
    if (!selectedProjectId) {
      setCenters([]);
      setFoods([]);
      setSelectedCenterId('');
      return;
    }

    let cancelled = false;

    async function loadProjectData() {
      setLoading(true);
      setMessage('');

      // پاک کردن اطلاعات پروژه قبلی
      setSelectedCenterId('');
      setCenters([]);
      setFoods([]);

      // دریافت مراکز مستقل از غذاها
      try {
        const centerData = await apiRequest(
          `/api/projects/${selectedProjectId}/centers`,
        );

        if (cancelled) return;

        const activeCenters = normalizeCenters(
          centerData.centers || [],
        ).filter(
          (center) =>
            center.project_id === Number(selectedProjectId),
        );

        setCenters(activeCenters);

        if (activeCenters.length > 0) {
          setSelectedCenterId(activeCenters[0].id);
        } else {
          setMessage(
            'برای پروژه انتخاب‌شده مرکز طبخ فعالی پیدا نشد.',
          );
        }
      } catch (error) {
        if (cancelled) return;

        setCenters([]);
        setSelectedCenterId('');

        setMessage(
          error instanceof Error
            ? `دریافت مراکز ناموفق بود: ${error.message}`
            : 'دریافت مراکز پروژه ناموفق بود.',
        );
      }

      if (cancelled) return;

      // دریافت غذاها مستقل از مراکز
      try {
        const foodData = await apiRequest(
          `/api/projects/${selectedProjectId}/foods`,
        );

        if (cancelled) return;

        const activeFoods: Food[] = (
          foodData.foods || []
        )
          .filter(
            (food: any) =>
              food.is_active === true ||
              food.is_active === 'true',
          )
          .map((food: any) => ({
            ...food,
            id: Number(food.id),
          }));

        setFoods(activeFoods);
      } catch (error) {
        if (cancelled) return;

        setFoods([]);

        setMessage((previous) => {
          const foodError =
            error instanceof Error
              ? error.message
              : 'خطای دریافت غذاها';

          return previous
            ? `${previous} | دریافت غذاها ناموفق بود: ${foodError}`
            : `دریافت غذاها ناموفق بود: ${foodError}`;
        });
      }

      if (!cancelled) {
        setLoading(false);
      }
    }

    loadProjectData();

    return () => {
      cancelled = true;
    };
  }, [selectedProjectId]);

  // ==========================================
  // دریافت برنامه غذایی
  // ==========================================
  useEffect(() => {
    if (!selectedProjectId || !selectedCenterId) {
      setDays(createEmptyDays(selectedYear, selectedMonth));
      setPlan(null);
      setCorrection(null);
      setRevisions([]);
      return;
    }

    let cancelled = false;

    async function loadPlan() {
      setLoading(true);
      setMessage('');

      try {
        const query = new URLSearchParams({
          project_id: String(selectedProjectId),
          center_id: String(selectedCenterId),
          year: String(selectedYear),
          month: String(selectedMonth),
        });

        const data = await apiRequest(`/api/menu-plans?${query}`);

        if (cancelled) return;

        setPlan(normalizePlan(data.plan));
        setCorrection(normalizeCorrection(data.correction));
        setRevisions(normalizeRevisions(data.revisions));

        setDays(
          mapPlanDays(
            selectedYear,
            selectedMonth,
            data.items || [],
          ),
        );
      } catch (error) {
        if (!cancelled) {
          setMessage(
            error instanceof Error
              ? error.message
              : 'دریافت برنامه غذایی ناموفق بود.',
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadPlan();

    return () => {
      cancelled = true;
    };
  }, [
    selectedProjectId,
    selectedCenterId,
    selectedYear,
    selectedMonth,
  ]);

  function updateFood(
    dayIndex: number,
    optionIndex: number,
    value: string,
  ) {
    if (isLocked) return;

    setDays((previous) =>
      previous.map((day, index) => {
        if (index !== dayIndex) return day;

        const options = [...day.options];

        options[optionIndex] = {
          ...options[optionIndex],
          foodId: value ? Number(value) : '',
          forecastPortions: value
            ? options[optionIndex].forecastPortions
            : 0,
        };

        return { ...day, options };
      }),
    );

    setMessage('');
  }

  function updateMealType(
    dayIndex: number,
    mealType: 'lunch_type_2' | 'dinner',
  ) {
    if (isLocked) return;

    setDays((previous) =>
      previous.map((day, index) => {
        if (index !== dayIndex) return day;

        const options = [...day.options];

        options[1] = {
          ...options[1],
          mealType,
        };

        return { ...day, options };
      }),
    );

    setMessage('');
  }

  function updatePortions(
    dayIndex: number,
    optionIndex: number,
    value: string,
  ) {
    if (isLocked) return;

    const cleaned = value
      .replace(/[^\d]/g, '')
      .slice(0, 4);

    setDays((previous) =>
      previous.map((day, index) => {
        if (index !== dayIndex) return day;

        const options = [...day.options];

        options[optionIndex] = {
          ...options[optionIndex],
          forecastPortions: cleaned ? Number(cleaned) : 0,
        };

        return { ...day, options };
      }),
    );

    setMessage('');
  }

  function buildItems() {
    return days.flatMap((day) =>
      day.options
        .map((option, index) => ({
          plan_date: day.date,
          food_id: option.foodId,
          planned_portions: option.forecastPortions,
          meal_type: option.mealType,
          slot_no: index + 1,
        }))
        .filter((item) => item.food_id !== ''),
    );
  }

  // بارگذاری مجدد برنامه از دیتابیس
  async function reloadCurrentPlan() {
    if (!selectedProjectId || !selectedCenterId) return;

    const query = new URLSearchParams({
      project_id: String(selectedProjectId),
      center_id: String(selectedCenterId),
      year: String(selectedYear),
      month: String(selectedMonth),
    });

    const data = await apiRequest(`/api/menu-plans?${query}`);

    setPlan(normalizePlan(data.plan));
    setCorrection(normalizeCorrection(data.correction));
    setRevisions(normalizeRevisions(data.revisions));

    setDays(
      mapPlanDays(
        selectedYear,
        selectedMonth,
        data.items || [],
      ),
    );
  }

  // ذخیره پیش‌نویس یا ثبت نهایی
  async function savePlan(finalize: boolean) {
    if (!selectedProjectId || !selectedCenter) {
      setMessage('ابتدا پروژه و مرکز طبخ فعال را انتخاب کن.');
      return;
    }

    const items = buildItems();

    if (!items.length) {
      setMessage('برای ثبت برنامه، حداقل یک غذا انتخاب کن.');
      return;
    }

    if (finalize) {
      const incomplete = items.some(
        (item) => item.planned_portions <= 0,
      );

      if (incomplete) {
        setMessage(
          'برای تمام غذاهای انتخاب‌شده باید تعداد پرس بیشتر از صفر وارد شود.',
        );
        return;
      }

      if (!finalizerName.trim()) {
        setMessage('نام ثبت‌کننده نهایی برنامه را وارد کن.');
        return;
      }

      const confirmed = window.confirm(
        isCorrectionEditing
          ? 'پس از ثبت نهایی اصلاحات، برنامه دوباره قفل می‌شود. ادامه می‌دهی؟'
          : 'پس از ثبت نهایی، برنامه قفل می‌شود. ادامه می‌دهی؟',
      );

      if (!confirmed) return;
    }

    setSaving(true);
    setMessage('');

    try {
      const saveBody: Record<string, any> = {
        project_id: Number(selectedProjectId),
        center_id: Number(selectedCenterId),
        year: selectedYear,
        month: selectedMonth,
        title: `برنامه غذایی ${monthNames[selectedMonth - 1]} ${selectedYear}`,
        expected_version: plan ? Number(plan.version) : 0,
        items,
      };

      if (isCorrectionEditing && correction) {
        saveBody.correction_request_id = Number(correction.id);
      }

      const saved = await apiRequest('/api/menu-plans', {
        method: 'PUT',
        body: JSON.stringify(saveBody),
      });

      if (finalize) {
        await apiRequest(
          `/api/menu-plans/${Number(saved.plan_id)}/finalize`,
          {
            method: 'POST',
            body: JSON.stringify({
              expected_version: Number(saved.version),
              finalized_by: finalizerName.trim(),
              ...(isCorrectionEditing && correction
                ? {
                    correction_request_id: Number(correction.id),
                  }
                : {}),
            }),
          },
        );

        setFinalizerName('');

        setMessage(
          isCorrectionEditing
            ? 'اصلاحات با موفقیت ثبت نهایی شد و برنامه دوباره قفل شد.'
            : 'برنامه غذایی با موفقیت ثبت نهایی و قفل شد.',
        );
      } else {
        setMessage(
          isCorrectionEditing
            ? 'اصلاحات با موفقیت در دیتابیس ذخیره شد.'
            : 'پیش‌نویس برنامه غذایی با موفقیت در دیتابیس ذخیره شد.',
        );
      }

      await reloadCurrentPlan();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'ذخیره برنامه ناموفق بود.',
      );
    } finally {
      setSaving(false);
    }
  }

  // ثبت درخواست اصلاح
  async function requestCorrection() {
    if (!plan) return;

    if (!requesterName.trim() || !requestReason.trim()) {
      setMessage('نام درخواست‌کننده و دلیل درخواست اصلاح را وارد کن.');
      return;
    }

    setSaving(true);
    setMessage('');

    try {
      const data = await apiRequest(
        `/api/menu-plans/${plan.id}/corrections`,
        {
          method: 'POST',
          body: JSON.stringify({
            requested_by: requesterName.trim(),
            reason: requestReason.trim(),
          }),
        },
      );

      setCorrection(normalizeCorrection(data.correction));
      setRequesterName('');
      setRequestReason('');

      setMessage('درخواست اصلاح در دیتابیس ثبت شد.');
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'ثبت درخواست اصلاح ناموفق بود.',
      );
    } finally {
      setSaving(false);
    }
  }

  // تأیید درخواست اصلاح
  async function approveCorrection() {
    if (!plan || !correction) return;

    if (!managerName.trim()) {
      setMessage('نام مدیر تأییدکننده را وارد کن.');
      return;
    }

    setSaving(true);
    setMessage('');

    try {
      const data = await apiRequest(
        `/api/menu-plans/${plan.id}/corrections/${correction.id}/approve`,
        {
          method: 'POST',
          body: JSON.stringify({
            approved_by: managerName.trim(),
          }),
        },
      );

      setCorrection(normalizeCorrection(data.correction));
      setManagerName('');

      setMessage(
        'درخواست اصلاح تأیید شد. امکان ویرایش برنامه فعال است.',
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'تأیید درخواست ناموفق بود.',
      );
    } finally {
      setSaving(false);
    }
  }

  // رد درخواست اصلاح
  async function rejectCorrection() {
    if (!plan || !correction) return;

    if (!managerName.trim()) {
      setMessage('نام مدیر ردکننده درخواست را وارد کن.');
      return;
    }

    const confirmed = window.confirm(
      'آیا از رد درخواست اصلاح برنامه اطمینان داری؟',
    );

    if (!confirmed) return;

    setSaving(true);
    setMessage('');

    try {
      const data = await apiRequest(
        `/api/menu-plans/${plan.id}/corrections/${correction.id}/reject`,
        {
          method: 'POST',
          body: JSON.stringify({
            rejected_by: managerName.trim(),
          }),
        },
      );

      setCorrection(normalizeCorrection(data.correction));
      setManagerName('');

      setMessage('درخواست اصلاح رد شد و برنامه همچنان قفل است.');
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'رد درخواست اصلاح ناموفق بود.',
      );
    } finally {
      setSaving(false);
    }
  }

  const totalForecast = days.reduce(
    (total, day) =>
      total +
      day.options.reduce(
        (sum, option) => sum + option.forecastPortions,
        0,
      ),
    0,
  );

  const statusText = isCorrectionEditing
    ? 'در حال اصلاح'
    : plan?.status === 'finalized'
      ? 'ثبت نهایی و قفل‌شده'
      : plan?.status === 'draft'
        ? 'پیش‌نویس ذخیره‌شده'
        : 'برنامه جدید';

  return (
    <div className="menu-plan-page" dir="rtl">
      <div className="menu-plan-header">
        <div>
          <h2>برنامه غذایی ماهیانه</h2>
          <p>
            تنظیم برنامه پیش‌بینی غذا و تعداد پرس به تفکیک پروژه و مرکز طبخ
          </p>
        </div>

        <span
          className={`plan-status ${
            plan?.status === 'finalized' ? 'final' : 'draft'
          }`}
        >
          {statusText}
        </span>
      </div>

      <div className="menu-plan-filters">
        <div className="menu-plan-field">
          <label>پروژه</label>

          <select
            value={selectedProjectId}
            onChange={(event) =>
              setSelectedProjectId(
                event.target.value
                  ? Number(event.target.value)
                  : '',
              )
            }
          >
            <option value="">انتخاب پروژه</option>

            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.project_name}
              </option>
            ))}
          </select>
        </div>

        <div className="menu-plan-field">
          <label>مرکز طبخ</label>

          <select
            value={selectedCenterId}
            onChange={(event) =>
              setSelectedCenterId(
                event.target.value
                  ? Number(event.target.value)
                  : '',
              )
            }
            disabled={loading || projectCenters.length === 0}
          >
            <option value="">انتخاب مرکز طبخ</option>

            {projectCenters.map((center) => (
              <option key={center.id} value={center.id}>
                {center.center_name}
              </option>
            ))}
          </select>
        </div>

        <div className="menu-plan-field">
          <label>سال</label>

          <input
            type="number"
            min="1400"
            max="1500"
            value={selectedYear}
            onChange={(event) =>
              setSelectedYear(Number(event.target.value))
            }
          />
        </div>

        <div className="menu-plan-field">
          <label>ماه</label>

          <select
            value={selectedMonth}
            onChange={(event) =>
              setSelectedMonth(Number(event.target.value))
            }
          >
            {monthNames.map((month, index) => (
              <option key={month} value={index + 1}>
                {month}
              </option>
            ))}
          </select>
        </div>
      </div>

      {!loading &&
        selectedProjectId &&
        projectCenters.length === 0 && (
          <div className="menu-plan-notice">
            برای پروژه انتخاب‌شده مرکز طبخ فعالی در دیتابیس پیدا نشد.
            وضعیت مرکز را در بخش مدیریت مراکز طبخ بررسی کن.
          </div>
        )}

      {selectedCenter && projectFoods.length === 0 && (
        <div className="menu-plan-notice">
          برای پروژه انتخاب‌شده غذای فعالی در بانک غذا وجود ندارد.
        </div>
      )}

      <div className="menu-plan-summary">
        <div>
          <span>پروژه</span>
          <strong>{selectedProject?.project_name || '—'}</strong>
        </div>

        <div>
          <span>مرکز طبخ</span>
          <strong>{selectedCenter?.center_name || '—'}</strong>
        </div>

        <div>
          <span>دوره برنامه</span>
          <strong>
            {monthNames[selectedMonth - 1]} {formatNumber(selectedYear)}
          </strong>
        </div>

        <div>
          <span>مجموع پرس پیش‌بینی‌شده</span>
          <strong>{formatNumber(totalForecast)}</strong>
        </div>
      </div>

      {loading && (
        <div className="menu-plan-notice">
          در حال دریافت اطلاعات از دیتابیس...
        </div>
      )}

      <div className="menu-plan-table-wrapper">
        <table className="menu-plan-table">
          <thead>
            <tr>
              <th rowSpan={2} className="date-column">
                تاریخ روز
              </th>
              <th colSpan={2} className="option-heading">
                ناهار
              </th>
              <th colSpan={3} className="option-heading">
                وعده دوم
              </th>
            </tr>

            <tr>
              <th>نام غذا</th>
              <th>پرس پیش‌بینی‌شده</th>
              <th>نوع وعده</th>
              <th>نام غذا</th>
              <th>پرس پیش‌بینی‌شده</th>
            </tr>
          </thead>

          <tbody>
            {days.map((day, dayIndex) => (
              <tr key={day.date}>
                <td className="menu-plan-day">
                  {formatNumber(day.day)} {monthNames[selectedMonth - 1]}
                </td>

                <td className="food-cell">
                  <select
                    className="menu-plan-food-select"
                    value={day.options[0].foodId}
                    disabled={isLocked || !selectedCenter || loading}
                    onChange={(event) =>
                      updateFood(dayIndex, 0, event.target.value)
                    }
                  >
                    <option value="">انتخاب غذا</option>

                    {projectFoods.map((food) => (
                      <option key={food.id} value={food.id}>
                        {food.food_name}
                      </option>
                    ))}
                  </select>
                </td>

                <td className="portions-cell">
                  <input
                    className="menu-plan-portions-input"
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    placeholder="تعداد پرس"
                    value={day.options[0].forecastPortions || ''}
                    disabled={
                      isLocked ||
                      !selectedCenter ||
                      day.options[0].foodId === ''
                    }
                    onChange={(event) =>
                      updatePortions(dayIndex, 0, event.target.value)
                    }
                  />
                </td>

                <td className="food-cell">
                  <select
                    className="menu-plan-food-select"
                    value={day.options[1].mealType}
                    disabled={isLocked || !selectedCenter || loading}
                    onChange={(event) =>
                      updateMealType(
                        dayIndex,
                        event.target.value as
                          | 'lunch_type_2'
                          | 'dinner',
                      )
                    }
                  >
                    <option value="lunch_type_2">ناهار نوع ۲</option>
                    <option value="dinner">شام</option>
                  </select>
                </td>

                <td className="food-cell">
                  <select
                    className="menu-plan-food-select"
                    value={day.options[1].foodId}
                    disabled={isLocked || !selectedCenter || loading}
                    onChange={(event) =>
                      updateFood(dayIndex, 1, event.target.value)
                    }
                  >
                    <option value="">انتخاب غذا</option>

                    {projectFoods.map((food) => (
                      <option key={food.id} value={food.id}>
                        {food.food_name}
                      </option>
                    ))}
                  </select>
                </td>

                <td className="portions-cell">
                  <input
                    className="menu-plan-portions-input"
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    placeholder="تعداد پرس"
                    value={day.options[1].forecastPortions || ''}
                    disabled={
                      isLocked ||
                      !selectedCenter ||
                      day.options[1].foodId === ''
                    }
                    onChange={(event) =>
                      updatePortions(dayIndex, 1, event.target.value)
                    }
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {message && (
        <div className="menu-plan-message">
          {message}
        </div>
      )}

      {/* وضعیت برنامه نهایی‌شده */}
      {isLocked && plan && (
        <div className="menu-plan-locked-message">
          <p>
            این برنامه نهایی شده و امکان ویرایش مستقیم آن وجود ندارد.
          </p>

          {/* ثبت درخواست جدید یا درخواست مجدد */}
          {(!correction ||
            correction.status === 'rejected' ||
            correction.status === 'completed') && (
            <div className="menu-plan-correction-panel">
              <h3>درخواست اصلاح برنامه</h3>

              <div className="menu-plan-field">
                <label>نام درخواست‌کننده</label>

                <input
                  value={requesterName}
                  onChange={(event) =>
                    setRequesterName(event.target.value)
                  }
                  placeholder="نام و نام خانوادگی"
                />
              </div>

              <div className="menu-plan-field">
                <label>دلیل درخواست اصلاح</label>

                <textarea
                  value={requestReason}
                  onChange={(event) =>
                    setRequestReason(event.target.value)
                  }
                  placeholder="دلیل نیاز به اصلاح برنامه را بنویس..."
                  rows={3}
                />
              </div>

              <button
                type="button"
                className="menu-plan-save"
                onClick={requestCorrection}
                disabled={saving}
              >
                {saving ? 'در حال ثبت...' : 'ثبت درخواست اصلاح'}
              </button>
            </div>
          )}

          {/* درخواست در انتظار تأیید */}
          {correction?.status === 'pending' && (
            <div className="menu-plan-correction-panel">
              <h3>درخواست اصلاح در انتظار تأیید مدیر پروژه</h3>

              <p>درخواست‌کننده: {correction.requested_by}</p>
              <p>دلیل درخواست: {correction.reason}</p>

              <div className="menu-plan-field">
                <label>نام مدیر پروژه</label>

                <input
                  value={managerName}
                  onChange={(event) =>
                    setManagerName(event.target.value)
                  }
                  placeholder="نام و نام خانوادگی مدیر پروژه"
                />
              </div>

              <div className="menu-plan-actions">
                <button
                  type="button"
                  className="menu-plan-finalize"
                  onClick={approveCorrection}
                  disabled={saving}
                >
                  تأیید درخواست و اجازه اصلاح
                </button>

                <button
                  type="button"
                  className="menu-plan-save"
                  onClick={rejectCorrection}
                  disabled={saving}
                >
                  رد درخواست اصلاح
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* برنامه در حال اصلاح */}
      {isCorrectionEditing && (
        <div className="menu-plan-locked-message">
          <strong>برنامه در وضعیت اصلاح قرار دارد.</strong>
          <p>دلیل اصلاح: {correction?.reason}</p>
          <p>تأییدکننده: {correction?.approved_by}</p>
        </div>
      )}

      {correction?.status === 'pending' && (
        <div className="menu-plan-message">
          درخواست اصلاح ثبت شده و تا زمان تأیید مدیر پروژه، برنامه قفل است.
        </div>
      )}

      {correction?.status === 'rejected' && (
        <div className="menu-plan-message">
          درخواست اصلاح قبلی رد شده است.
          در صورت نیاز می‌توان درخواست جدید ثبت کرد.
          <p>ردکننده: {correction.rejected_by || '—'}</p>
        </div>
      )}

      {/* سوابق نسخه‌ها */}
      {revisions.length > 0 && (
        <div className="menu-plan-correction-panel">
          <h3>سابقه ثبت نهایی و اصلاحات برنامه</h3>

          {revisions.map((revision) => (
            <div key={revision.id}>
              <p>
                نسخه شماره {formatNumber(revision.revision_no)}
              </p>
              <p>دلیل: {revision.reason || '—'}</p>
              <p>درخواست‌کننده: {revision.requested_by || '—'}</p>
              <p>مدیر تأییدکننده: {revision.approved_by || '—'}</p>
              <p>ثبت‌کننده نهایی: {revision.finalized_by}</p>
              <p>تاریخ ثبت: {toFaDate(revision.created_at)}</p>
            </div>
          ))}
        </div>
      )}

      {/* دکمه‌های ذخیره و ثبت نهایی */}
      <div className="menu-plan-actions">
        {!isLocked && (
          <>
            <button
              type="button"
              className="menu-plan-save"
              onClick={() => savePlan(false)}
              disabled={!selectedCenter || saving || loading}
            >
              {saving
                ? 'در حال ذخیره...'
                : isCorrectionEditing
                  ? 'ذخیره موقت اصلاحات'
                  : 'ذخیره پیش‌نویس'}
            </button>

            <div className="menu-plan-field">
              <label>نام ثبت‌کننده نهایی</label>

              <input
                value={finalizerName}
                onChange={(event) =>
                  setFinalizerName(event.target.value)
                }
                placeholder="نام و نام خانوادگی"
                disabled={saving}
              />
            </div>

            <button
              type="button"
              className="menu-plan-finalize"
              onClick={() => savePlan(true)}
              disabled={!selectedCenter || saving || loading}
            >
              {saving
                ? 'در حال ثبت...'
                : isCorrectionEditing
                  ? 'ثبت نهایی اصلاحات'
                  : 'ثبت نهایی برنامه'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

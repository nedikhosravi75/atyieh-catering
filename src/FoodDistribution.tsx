
import { apiFetch } from './auth';
import { useEffect, useMemo, useState } from 'react';
import DateObject from 'react-date-object';
import persian from 'react-date-object/calendars/persian';
import persian_fa from 'react-date-object/locales/persian_fa';
import { ALLOWED_PROJECTS } from './projectConfig';
import './FoodDistribution.css';
import PersianDatePicker from './PersianDatePicker';

const TOLERANCE_PERCENT = 15;

type MealType = 'lunch' | 'lunch_type_2' | 'dinner';

type Food = {
  id: number;
  code: string;
  name: string;
  active: boolean;
};

type Center = {
  id: number;
  code: string;
  name: string;
  active: boolean;
};

type DistributionRow = {
  key: string;
  foodId: number;
  foodCode: string;
  foodName: string;
  mealType: MealType;
  forecastPortions: number;
  actualPortions: number;
  offPlanReason: string;
  persisted: boolean;
};

type ApiDistribution = {
  id: number;
  food_id: number;
  food_code: string;
  food_name: string;
  distributed_portions: number;
  meal_type: MealType;
  description: string | null;
  registered_by: string | null;
  status: 'draft' | 'final';
};

type ApiMenuItem = {
  plan_date: string;
  food_id: number;
  food_code: string;
  food_name: string;
  planned_portions: number;
  meal_type: MealType;
  description?: string | null;
};

const KNOWN_CENTERS: Center[] = [
  {
    id: 1,
    code: 'CTR-002',
    name: 'مرکز طبخ و توزیع غذا ورق خودرو چهارمحال و بختیاری ۲ (تاراز)',
    active: true,
  },
  {
    id: 2,
    code: 'CTR-001',
    name: 'مرکز طبخ و توزیع غذا ورق خودرو چهارمحال و بختیاری ۱',
    active: true,
  },
  {
    id: 3,
    code: 'CTR-003',
    name: 'مرکز طبخ و توزیع غذا فولاد سفید دشت چهارمحال و بختیاری',
    active: true,
  },
];

const monthNames = [
  'فروردین', 'اردیبهشت', 'خرداد', 'تیر',
  'مرداد', 'شهریور', 'مهر', 'آبان',
  'آذر', 'دی', 'بهمن', 'اسفند',
];

const mealLabels: Record<MealType, string> = {
  lunch: 'ناهار',
  lunch_type_2: 'ناهار نوع ۲',
  dinner: 'شام',
};

function toPersianDigits(value: number | string) {
  return String(value).replace(
    /\d/g,
    digit => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)],
  );
}

function toISODate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getPersianDate(date: Date) {
  const dateObject = new DateObject({
    date,
    calendar: persian,
    locale: persian_fa,
  });

  return {
    year: dateObject.year,
    month: dateObject.month.number,
    day: dateObject.day,
  };
}

function getVariance(forecast: number, actual: number) {
  if (forecast <= 0) return null;
  return Math.abs(actual - forecast) / forecast * 100;
}

function parseMealType(value: unknown): MealType | null {
  if (
    value === 'lunch' ||
    value === 'lunch_type_2' ||
    value === 'dinner'
  ) {
    return value;
  }

  return null;
}

function normalizeActive(value: unknown): boolean {
  if (value === undefined || value === null) return true;

  return (
    value === true ||
    value === 1 ||
    value === '1' ||
    value === 'true' ||
    value === 't' ||
    value === 'yes' ||
    value === 'active'
  );
}

function extractList(data: any, key: string): any[] {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.[key])) return data[key];
  if (Array.isArray(data?.data?.[key])) return data.data[key];
  if (Array.isArray(data?.data)) return data.data;
  if (Array.isArray(data?.result?.[key])) return data.result[key];
  if (Array.isArray(data?.result)) return data.result;
  return [];
}

function normalizeCenters(data: any): Center[] {
  const list = extractList(data, 'centers');

  return list
    .map((item: any) => ({
      id: Number(item.id ?? item.center_id),
      code: String(item.center_code ?? item.code ?? ''),
      name: String(item.center_name ?? item.name ?? ''),
      active: true,
    }))
    .filter(
      (item: Center) =>
        Number.isFinite(item.id) &&
        item.id > 0 &&
        item.name.trim() !== '',
    );
}

function normalizeFoods(data: any): Food[] {
  const list = extractList(data, 'foods');

  return list
    .map((item: any) => ({
      id: Number(item.id ?? item.food_id),
      code: String(item.food_code ?? item.code ?? ''),
      name: String(item.food_name ?? item.name ?? ''),
      active: normalizeActive(
        item.is_active ?? item.active ?? item.status,
      ),
    }))
    .filter(
      (item: Food) =>
        Number.isFinite(item.id) &&
        item.id > 0 &&
        item.active,
    );
}

async function apiRequest<T>(
  path: string,
  options?: RequestInit,
): Promise<T> {
  const response = await apiFetch(path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
  });

  const data = await response.json().catch(() => null);

  if (!response.ok || data?.status === 'error') {
    throw new Error(
      data?.message ||
      `خطا در ارتباط با سرور (${response.status})`,
    );
  }

  return data as T;
}

export default function FoodDistribution() {
  const projects = ALLOWED_PROJECTS;

  const [projectId, setProjectId] = useState<number>(
    ALLOWED_PROJECTS[0]?.id ?? 1,
  );

  const [centers, setCenters] = useState<Center[]>([]);
  const [foods, setFoods] = useState<Food[]>([]);
  const [centerId, setCenterId] = useState<number | ''>('');

  const [distributionDate, setDistributionDate] = useState(
    toISODate(new Date()),
  );

  const [registeredBy, setRegisteredBy] = useState('');
  const [rows, setRows] = useState<DistributionRow[]>([]);

  const [newFoodCode, setNewFoodCode] = useState('');
  const [newFoodReason, setNewFoodReason] = useState('');
  const [newFoodMealType, setNewFoodMealType] =
    useState<MealType>('lunch');

  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [isLocked, setIsLocked] = useState(false);
  const [hasSavedRecord, setHasSavedRecord] = useState(false);

  const selectedProjectConfig = projects.find(
    project => Number(project.id) === Number(projectId),
  );

  const projectCenters = useMemo(() => {
    const allowedCenterIds =
      selectedProjectConfig?.centerIds ?? [];

    return centers.filter(center =>
      allowedCenterIds.map(Number).includes(Number(center.id)),
    );
  }, [centers, selectedProjectConfig]);

  const projectFoods = useMemo(
    () => foods.filter(food => food.active),
    [foods],
  );

  const selectedCenter = projectCenters.find(
    center => center.id === centerId,
  );

  const selectedDate = new Date(
    `${distributionDate}T12:00:00`,
  );

  const persianDate = getPersianDate(selectedDate);

  const allowedDate = (() => {
    const today = new Date();
    today.setHours(12, 0, 0, 0);

    const selected = new Date(
      `${distributionDate}T12:00:00`,
    );
    selected.setHours(12, 0, 0, 0);

    const difference = Math.floor(
      (today.getTime() - selected.getTime()) / 86400000,
    );

    return (
      Number.isFinite(selected.getTime()) &&
      difference >= 0 &&
      difference <= 7
    );
  })();

  // دریافت مراکز و غذاهای پروژه
  useEffect(() => {
    let cancelled = false;

    async function loadProjectData() {
      setIsLoading(true);
      setMessage('');
      setCenters([]);
      setFoods([]);
      setCenterId('');
      setRows([]);
      setRegisteredBy('');
      setIsLocked(false);
      setHasSavedRecord(false);

      try {
        const [centersResult, foodsResult] =
          await Promise.allSettled([
            apiRequest<any>(
              `/api/projects/${projectId}/centers`,
            ),
            apiRequest<any>(
              `/api/projects/${projectId}/foods`,
            ),
          ]);

        if (cancelled) return;

        const allowedCenterIds =
          projects.find(
            project => Number(project.id) === Number(projectId),
          )?.centerIds ?? [];

        const fallbackCenters = KNOWN_CENTERS.filter(center =>
          allowedCenterIds.map(Number).includes(Number(center.id)),
        );

        let apiCenters: Center[] = [];

        if (centersResult.status === 'fulfilled') {
          apiCenters = normalizeCenters(centersResult.value);
        }

        const validApiCenters = apiCenters.filter(center =>
          allowedCenterIds.map(Number).includes(Number(center.id)),
        );

        const finalCenters =
          validApiCenters.length > 0
            ? validApiCenters
            : fallbackCenters;

        setCenters(finalCenters);

        if (finalCenters.length === 0) {
          setMessage(
            'برای این پروژه هیچ مرکز طبخ مجازی تعریف نشده است.',
          );
        }

        if (foodsResult.status === 'fulfilled') {
          setFoods(normalizeFoods(foodsResult.value));
        } else {
          setMessage(
            foodsResult.reason instanceof Error
              ? foodsResult.reason.message
              : 'خطا در دریافت غذاها',
          );
        }

        if (centersResult.status === 'rejected') {
          setMessage(
            previous =>
              [
                previous,
                centersResult.reason instanceof Error
                  ? `خطای دریافت مراکز: ${centersResult.reason.message}`
                  : 'خطای دریافت مراکز',
              ].filter(Boolean).join(' | '),
          );
        }
      } catch (error) {
        if (!cancelled) {
          setMessage(
            error instanceof Error
              ? error.message
              : 'دریافت اطلاعات پروژه ناموفق بود.',
          );
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    loadProjectData();

    return () => {
      cancelled = true;
    };
  }, [projectId]);

  // انتخاب خودکار اولین مرکز مجاز پروژه
  useEffect(() => {
    if (projectCenters.length === 0) {
      setCenterId('');
      return;
    }

    const exists = projectCenters.some(
      center => center.id === Number(centerId),
    );

    if (!exists) {
      setCenterId(projectCenters[0].id);
    }
  }, [projectCenters, centerId]);

  // دریافت و ادغام برنامه غذایی و توزیع‌های ذخیره‌شده
  useEffect(() => {
    let cancelled = false;

    async function loadDistributionData() {
      if (!selectedCenter || !distributionDate) {
        setRows([]);
        setRegisteredBy('');
        setIsLocked(false);
        setHasSavedRecord(false);
        return;
      }

      setIsLoading(true);
      setRows([]);
      setRegisteredBy('');
      setIsLocked(false);
      setHasSavedRecord(false);
      setMessage('');

      try {
        const [distributionResponse, menuResponse] =
          await Promise.all([
            apiRequest<{
              distributions?: ApiDistribution[];
            }>(
              `/api/distributions?project_id=${projectId}&center_id=${centerId}&distribution_date=${distributionDate}`,
            ),
            apiRequest<{
              items?: ApiMenuItem[];
            }>(
              `/api/menu-plans?project_id=${projectId}&center_id=${centerId}&year=${persianDate.year}&month=${persianDate.month}`,
            ),
          ]);

        if (cancelled) return;

        const savedItems =
          distributionResponse.distributions || [];

        const menuItems = menuResponse.items || [];

        const plannedItems = menuItems.filter(
          item =>
            String(item.plan_date).slice(0, 10) ===
            distributionDate,
        );

        const rowMap = new Map<string, DistributionRow>();
        let invalidMealCount = 0;

        // ابتدا تمام ردیف‌های برنامه غذایی
        plannedItems.forEach(item => {
          const mealType = parseMealType(item.meal_type);

          if (!mealType) {
            invalidMealCount++;
            return;
          }

          const foodId = Number(item.food_id);

          if (!Number.isSafeInteger(foodId) || foodId <= 0) {
            return;
          }

          const key = `${foodId}_${mealType}`;
          const portions = Math.max(
            0,
            Number(item.planned_portions) || 0,
          );

          const existing = rowMap.get(key);

          if (existing) {
            existing.forecastPortions += portions;
            return;
          }

          const food = projectFoods.find(
            candidate => candidate.id === foodId,
          );

          rowMap.set(key, {
            key,
            foodId,
            foodCode: item.food_code || food?.code || '',
            foodName:
              item.food_name ||
              food?.name ||
              item.food_code ||
              'غذای نامشخص',
            mealType,
            forecastPortions: portions,
            actualPortions: 0,
            offPlanReason: '',
            persisted: false,
          });
        });

        // سپس ردیف‌های ذخیره‌شده
        savedItems.forEach(item => {
          const mealType = parseMealType(item.meal_type);

          if (!mealType) {
            invalidMealCount++;
            return;
          }

          const foodId = Number(item.food_id);

          if (!Number.isSafeInteger(foodId) || foodId <= 0) {
            return;
          }

          const key = `${foodId}_${mealType}`;
          const food = projectFoods.find(
            candidate => candidate.id === foodId,
          );

          const existing = rowMap.get(key);

          if (existing) {
            existing.actualPortions = Math.max(
              0,
              Number(item.distributed_portions) || 0,
            );

            existing.persisted = true;
            existing.offPlanReason = item.description || '';

            if (!existing.foodCode) {
              existing.foodCode = item.food_code || food?.code || '';
            }

            return;
          }

          rowMap.set(key, {
            key,
            foodId,
            foodCode: item.food_code || food?.code || '',
            foodName:
              item.food_name ||
              food?.name ||
              item.food_code ||
              'غذای نامشخص',
            mealType,
            forecastPortions: 0,
            actualPortions: Math.max(
              0,
              Number(item.distributed_portions) || 0,
            ),
            offPlanReason: item.description || '',
            persisted: true,
          });
        });

        if (cancelled) return;

        if (savedItems.length > 0) {
          setRegisteredBy(savedItems[0].registered_by || '');
          setHasSavedRecord(true);
          setIsLocked(
            savedItems.some(item => item.status === 'final'),
          );
        } else {
          setRegisteredBy('');
          setHasSavedRecord(false);
          setIsLocked(false);
        }

        setRows([...rowMap.values()]);

        if (invalidMealCount > 0) {
          setMessage(
            `${invalidMealCount} ردیف با نوع وعده نامعتبر از سرور دریافت شد و برای جلوگیری از ثبت اشتباه نمایش داده نشد.`,
          );
        }
      } catch (error) {
        if (!cancelled) {
          setMessage(
            error instanceof Error
              ? error.message
              : 'دریافت اطلاعات توزیع ناموفق بود.',
          );
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    loadDistributionData();

    return () => {
      cancelled = true;
    };
  }, [
    projectId,
    centerId,
    distributionDate,
    persianDate.year,
    persianDate.month,
    selectedCenter?.id,
    projectFoods,
  ]);

  function updateActual(key: string, value: string) {
    if (isLocked) return;

    const cleaned = value
      .replace(/[۰-۹]/g, digit =>
        String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)),
      )
      .replace(/[٠-٩]/g, digit =>
        String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)),
      )
      .replace(/[^\d]/g, '')
      .slice(0, 4);

    setRows(previous =>
      previous.map(row =>
        row.key === key
          ? {
              ...row,
              actualPortions:
                cleaned === '' ? 0 : Number(cleaned),
            }
          : row,
      ),
    );
  }

  function addFood() {
    if (isLocked) return;

    const food = projectFoods.find(
      item => item.code === newFoodCode,
    );

    if (!food) {
      setMessage('ابتدا غذا را انتخاب کن.');
      return;
    }

    const key = `${food.id}_${newFoodMealType}`;

    if (rows.some(row => row.key === key)) {
      setMessage('این غذا برای این وعده قبلاً ثبت شده است.');
      return;
    }

    if (!newFoodReason.trim()) {
      setMessage(
        'برای غذای خارج از برنامه، درج دلیل الزامی است.',
      );
      return;
    }

    setRows(previous => [
      ...previous,
      {
        key,
        foodId: food.id,
        foodCode: food.code,
        foodName: food.name,
        mealType: newFoodMealType,
        forecastPortions: 0,
        actualPortions: 0,
        offPlanReason: newFoodReason.trim(),
        persisted: false,
      },
    ]);

    setNewFoodCode('');
    setNewFoodReason('');
    setMessage('غذای خارج از برنامه اضافه شد.');
  }

  function removeFood(key: string) {
    if (isLocked) return;

    const row = rows.find(item => item.key === key);

    if (row?.persisted) {
      setMessage(
        'این ردیف قبلاً ذخیره شده است. حذف آن از دیتابیس پس از اصلاح API سرور فعال خواهد شد.',
      );
      return;
    }

    setRows(previous =>
      previous.filter(item => item.key !== key),
    );
  }

  async function saveDistribution(finalize: boolean) {
    if (isSaving) return;

    if (!selectedCenter) {
      setMessage('ابتدا مرکز طبخ را انتخاب کن.');
      return;
    }

    if (!allowedDate) {
      setMessage(
        'ثبت عادی فقط در روز توزیع و تا ۷ روز تقویمی پس از آن مجاز است.',
      );
      return;
    }

    if (!registeredBy.trim()) {
      setMessage('نام ثبت‌کننده را وارد کن.');
      return;
    }

    const invalidRows = rows.filter(
      row => !parseMealType(row.mealType),
    );

    if (invalidRows.length > 0) {
      setMessage(
        'نوع وعده یک یا چند ردیف معتبر نیست. لطفاً اطلاعات را بررسی کن.',
      );
      return;
    }

    const validRows = rows.filter(
      row => row.actualPortions > 0,
    );

    if (validRows.length === 0) {
      setMessage(
        'حداقل یک ردیف با تعداد پرس بیشتر از صفر وارد کن.',
      );
      return;
    }

    if (
      finalize &&
      !window.confirm(
        'پس از ثبت نهایی، اطلاعات این روز قفل می‌شود. آیا مطمئن هستی؟',
      )
    ) {
      return;
    }

    setIsSaving(true);
    setMessage('');

    try {
      await apiRequest('/api/distributions', {
        method: 'PUT',
        body: JSON.stringify({
          project_id: projectId,
          center_id: Number(centerId),
          distribution_date: distributionDate,
          registered_by: registeredBy.trim(),
          status: finalize ? 'final' : 'draft',
          items: validRows.map(row => ({
            food_id: row.foodId,
            distributed_portions: row.actualPortions,
            meal_type: row.mealType,
            description: row.offPlanReason || '',
          })),
        }),
      });

      const response = await apiRequest<{
        distributions?: ApiDistribution[];
      }>(
        `/api/distributions?project_id=${projectId}&center_id=${centerId}&distribution_date=${distributionDate}`,
      );

      const savedItems = response.distributions || [];

      if (savedItems.length === 0) {
        throw new Error(
          'ذخیره انجام شد اما اطلاعاتی در پاسخ دیتابیس پیدا نشد.',
        );
      }

      const savedKeys = new Set(
        savedItems.map(item => {
          const mealType = parseMealType(item.meal_type);
          return mealType
            ? `${Number(item.food_id)}_${mealType}`
            : '';
        }),
      );

      setRows(previous =>
        previous.map(row => ({
          ...row,
          persisted: savedKeys.has(row.key),
        })),
      );

      setRegisteredBy(savedItems[0].registered_by || registeredBy);

      setIsLocked(
        savedItems.some(item => item.status === 'final'),
      );

      setHasSavedRecord(true);

      setMessage(
        finalize
          ? 'عملیات توزیع با موفقیت در دیتابیس ثبت نهایی و قفل شد.'
          : 'پیش‌نویس عملیات توزیع با موفقیت در دیتابیس ذخیره شد.',
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'ذخیره اطلاعات در دیتابیس ناموفق بود.',
      );
    } finally {
      setIsSaving(false);
    }
  }

  const totalForecast = rows.reduce(
    (sum, row) => sum + row.forecastPortions,
    0,
  );

  const totalActual = rows.reduce(
    (sum, row) => sum + row.actualPortions,
    0,
  );

  const dailyVariance = getVariance(
    totalForecast,
    totalActual,
  );

  return (
    <div className="distribution-page" dir="rtl">

      <div className="distribution-header">
        <div className="distribution-brand">
          <img
            src="/atyieh-logo.png?v=1"
            alt="لوگوی آتیه تعاون سپاهان"
            className="distribution-logo"
          />

          <div className="distribution-brand-text">
            <h2>شرکت آتیه تعاون سپاهان</h2>
            <p>سامانه مدیریت عملیات طبخ و توزیع غذا</p>
            <span>ثبت عملیات توزیع غذا</span>
          </div>
        </div>

        <span
          className={`distribution-status ${
            isLocked ? 'final' : 'draft'
          }`}
        >
          {isLocked
            ? 'ثبت نهایی و قفل‌شده'
            : 'قابل ثبت و ویرایش'}
        </span>
      </div>

      <div className="distribution-filters">

        <div className="distribution-field">
          <label>پروژه</label>

          <select
            value={projectId}
            onChange={event =>
              setProjectId(Number(event.target.value))
            }
          >
            {projects.map(item => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </div>

        <div className="distribution-field">
          <label>مرکز طبخ</label>

          <select
            value={centerId}
            onChange={event =>
              setCenterId(
                event.target.value
                  ? Number(event.target.value)
                  : '',
              )
            }
          >
            <option value="">انتخاب مرکز طبخ</option>

            {projectCenters.map(center => (
              <option key={center.id} value={center.id}>
                {center.name}
              </option>
            ))}
          </select>
        </div>

        <div className="distribution-field">
          <label>تاریخ توزیع</label>

          <PersianDatePicker
            value={distributionDate}
            onChange={setDistributionDate}
          />

          <small>
            {toPersianDigits(persianDate.day)}{' '}
            {monthNames[persianDate.month - 1]}{' '}
            {toPersianDigits(persianDate.year)}
          </small>
        </div>

        <div className="distribution-field">
          <label>نام ثبت‌کننده</label>

          <input
            type="text"
            value={registeredBy}
            disabled={isLocked}
            onChange={event =>
              setRegisteredBy(event.target.value)
            }
            placeholder="نام و نام خانوادگی"
          />
        </div>

      </div>

      {isLoading && (
        <div className="distribution-notice">
          در حال دریافت اطلاعات از دیتابیس...
        </div>
      )}

      {message && (
        <div className="distribution-message">
          {message}
        </div>
      )}

      {!isLoading && projectCenters.length === 0 && (
        <div className="distribution-notice">
          هیچ مرکز مجازی برای این پروژه دریافت نشده است.
          جزئیات دریافت اطلاعات در پیام بالا نمایش داده می‌شود.
        </div>
      )}

      {selectedCenter && (
        <>
          <div className="distribution-summary">

            <div>
              <span>تاریخ عملیات</span>
              <strong>
                {toPersianDigits(persianDate.day)}{' '}
                {monthNames[persianDate.month - 1]}{' '}
                {toPersianDigits(persianDate.year)}
              </strong>
            </div>

            <div>
              <span>مجموع پرس پیش‌بینی‌شده</span>
              <strong>
                {toPersianDigits(totalForecast)}
              </strong>
            </div>

            <div>
              <span>مجموع پرس توزیع‌شده</span>
              <strong>
                {toPersianDigits(totalActual)}
              </strong>
            </div>

            <div>
              <span>اختلاف روزانه</span>
              <strong
                className={
                  dailyVariance !== null &&
                  dailyVariance > TOLERANCE_PERCENT
                    ? 'variance-warning'
                    : ''
                }
              >
                {dailyVariance === null
                  ? 'خارج از برنامه'
                  : `${toPersianDigits(
                      dailyVariance.toFixed(1),
                    )}٪`}
              </strong>
            </div>

          </div>

          <div className="distribution-table-wrapper">
            <table className="distribution-table">

              <thead>
                <tr>
                  <th>ردیف</th>
                  <th>نام غذا</th>
                  <th>وعده غذایی</th>
                  <th>پرس پیش‌بینی‌شده</th>
                  <th>پرس توزیع‌شده</th>
                  <th>اختلاف درصدی</th>
                  <th>وضعیت</th>
                  <th>عملیات</th>
                </tr>
              </thead>

              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="distribution-empty">
                      برای این تاریخ در برنامه غذایی، غذایی ثبت نشده است.
                      می‌توانی غذای خارج از برنامه را اضافه کنی.
                    </td>
                  </tr>
                ) : (
                  rows.map((row, index) => {
                    const variance = getVariance(
                      row.forecastPortions,
                      row.actualPortions,
                    );

                    const warning =
                      variance !== null &&
                      variance > TOLERANCE_PERCENT;

                    return (
                      <tr key={row.key}>
                        <td>{toPersianDigits(index + 1)}</td>

                        <td>
                          <strong>{row.foodName}</strong>

                          {row.forecastPortions === 0 && (
                            <small className="off-plan-label">
                              خارج از برنامه
                              {row.offPlanReason
                                ? ` ـ ${row.offPlanReason}`
                                : ''}
                            </small>
                          )}
                        </td>

                        <td>{mealLabels[row.mealType]}</td>

                        <td>
                          {toPersianDigits(row.forecastPortions)}
                        </td>

                        <td>
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={4}
                            value={
                              row.actualPortions === 0
                                ? ''
                                : toPersianDigits(
                                    row.actualPortions,
                                  )
                            }
                            disabled={isLocked}
                            placeholder="تعداد پرس"
                            onChange={event =>
                              updateActual(
                                row.key,
                                event.target.value,
                              )
                            }
                          />
                        </td>

                        <td
                          className={
                            warning ? 'variance-warning' : ''
                          }
                        >
                          {variance === null
                            ? '—'
                            : `${toPersianDigits(
                                variance.toFixed(1),
                              )}٪`}
                        </td>

                        <td>
                          {row.forecastPortions === 0
                            ? 'خارج از برنامه'
                            : warning
                              ? 'نیازمند بررسی'
                              : 'در محدوده مجاز'}
                        </td>

                        <td>
                          {!isLocked &&
                            row.forecastPortions === 0 && (
                              <button
                                type="button"
                                className="distribution-remove"
                                onClick={() =>
                                  removeFood(row.key)
                                }
                              >
                                حذف
                              </button>
                            )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>

            </table>
          </div>

          {!isLocked && (
            <div className="distribution-add-panel">
              <h3>افزودن غذای خارج از برنامه</h3>

              <p>
                در صورت توزیع غذایی که در برنامه روزانه ثبت نشده است،
                دلیل آن باید درج شود.
              </p>

              <div className="distribution-add-fields">

                <div className="distribution-field">
                  <label>انتخاب غذا</label>

                  <select
                    value={newFoodCode}
                    onChange={event =>
                      setNewFoodCode(event.target.value)
                    }
                  >
                    <option value="">انتخاب غذا</option>

                    {projectFoods
                      .filter(
                        food =>
                          !rows.some(
                            row =>
                              row.foodCode === food.code &&
                              row.mealType === newFoodMealType,
                          ),
                      )
                      .map(food => (
                        <option
                          key={food.code}
                          value={food.code}
                        >
                          {food.name}
                        </option>
                      ))}
                  </select>
                </div>

                <div className="distribution-field">
                  <label>وعده غذایی</label>

                  <select
                    value={newFoodMealType}
                    onChange={event =>
                      setNewFoodMealType(
                        event.target.value as MealType,
                      )
                    }
                  >
                    <option value="lunch">ناهار</option>
                    <option value="lunch_type_2">
                      ناهار نوع ۲
                    </option>
                    <option value="dinner">شام</option>
                  </select>
                </div>

                <div className="distribution-field">
                  <label>دلیل توزیع خارج از برنامه</label>

                  <input
                    type="text"
                    value={newFoodReason}
                    onChange={event =>
                      setNewFoodReason(event.target.value)
                    }
                    placeholder="شرح دلیل"
                  />
                </div>

                <button type="button" onClick={addFood}>
                  افزودن غذا
                </button>

              </div>
            </div>
          )}

          {dailyVariance !== null &&
            dailyVariance > TOLERANCE_PERCENT && (
              <div className="distribution-warning">
                اختلاف مجموع پرس توزیع‌شده با پیش‌بینی بیش از ۱۵ درصد است؛
                این عملیات نیازمند بررسی است.
              </div>
            )}

          {!allowedDate && (
            <div className="distribution-warning">
              این تاریخ خارج از بازه ثبت عادی است. ثبت دیرهنگام در نسخه فعلی
              فعال نیست و به تأیید مدیر پروژه نیاز دارد.
            </div>
          )}

          {isLocked && (
            <div className="distribution-locked">
              این عملیات ثبت نهایی شده است و امکان ویرایش مستقیم آن وجود ندارد.
            </div>
          )}

          {hasSavedRecord && !isLocked && (
            <div className="distribution-notice">
              اطلاعات این روز قبلاً در دیتابیس ذخیره شده است.
            </div>
          )}

          {!isLocked && (
            <div className="distribution-actions">
              <button
                type="button"
                className="distribution-save"
                disabled={!allowedDate || isSaving || isLoading}
                onClick={() => saveDistribution(false)}
              >
                {isSaving
                  ? 'در حال ذخیره...'
                  : 'ذخیره پیش‌نویس'}
              </button>

              <button
                type="button"
                className="distribution-finalize"
                disabled={!allowedDate || isSaving || isLoading}
                onClick={() => saveDistribution(true)}
              >
                {isSaving
                  ? 'در حال ثبت...'
                  : 'ثبت نهایی و قفل عملیات'}
              </button>
            </div>
          )}
        </>
      )}

    </div>
  );
}

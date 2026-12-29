import { useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch } from './auth';
import * as XLSX from 'xlsx';

import DatePicker from 'react-multi-date-picker';
import DateObject from 'react-date-object';
import persian from 'react-date-object/calendars/persian';
import persian_fa from 'react-date-object/locales/persian_fa';
import gregorian from 'react-date-object/calendars/gregorian';

import './Warehouse.css';

type WarehouseSection =
  | 'dashboard'
  | 'inventory'
  | 'reorder'
  | 'forecast'
  | 'purchases'
  | 'receipts'
  | 'issues'
  | 'returns'
  | 'reports';

type Project = {
  id: string;
  project_name: string;
};

type Center = {
  id: string;
  project_id: string;
  center_name: string;
  is_active: boolean;
};

type Ingredient = {
  id: string;
  project_id: string;
  ingredient_code: string;
  ingredient_name: string;
  unit: string;
  description?: string;
  is_active: boolean;
};

type WarehouseInfo = {
  id: string;
  project_id: string;
  center_id: string;
  warehouse_code: string;
  warehouse_name: string;
  warehouse_type: string;
  is_active: boolean;
  project_name: string;
  center_name: string;
};

type ReorderSetting = {
  ingredient_id: string;
  ingredient_code: string;
  ingredient_name: string;
  base_unit: string | null;
  unit_status: string | null;
  forecast_enabled: boolean;
  reorder_point: number;
  safety_stock_percent: number;
};

type ForecastLine = {
  ingredient_id: string | number;
  ingredient_code?: string;
  ingredient_name: string;
  base_unit?: string | null;
  unit?: string | null;
  standard_quantity: number;
  procurement_requirement: number;
  available_stock: number;
  usable_stock: number;
  procurement_shortfall: number;
};

type IncompleteAnalysis = {
  ingredient_id?: string | number;
  ingredient_code?: string;
  ingredient_name?: string;
  reason?: string;
  message?: string;
  [key: string]: unknown;
};

type ImportedRow = {
  code: string;
  name: string;
  unit: string;
  quantity: number | '';
  errors: string[];
};

const sections: {
  id: WarehouseSection;
  title: string;
  icon: string;
}[] = [
  { id: 'dashboard', title: 'داشبورد انبار', icon: '▦' },
  { id: 'forecast', title: 'پیش‌بینی نیاز مواد اولیه', icon: '◷' },
  { id: 'inventory', title: 'موجودی و گردش کالا', icon: '▥' },
  { id: 'reorder', title: 'تنظیمات نقطه سفارش', icon: '⚙' },
  { id: 'purchases', title: 'درخواست‌های خرید', icon: '🛒' },
  { id: 'receipts', title: 'رسید و ورود کالا', icon: '↓' },
  { id: 'issues', title: 'حواله و خروج کالا', icon: '↑' },
  { id: 'returns', title: 'برگشت از مصرف', icon: '↶' },
  { id: 'reports', title: 'گزارش‌ها و تحلیل', icon: '▧' },
];

const excelHeaders = [
  'کد کالا',
  'نام کالا',
  'واحد',
  'مقدار موجودی اولیه',
];

function toEnglishDigits(value: string) {
  return value.replace(/[۰-۹]/g, (digit) =>
    String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit))
  );
}

function formatNumber(value: number) {
  return new Intl.NumberFormat('fa-IR', {
    maximumFractionDigits: 3,
  }).format(value);
}

function getLocalDateValue(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

function getCurrentMonthRange() {
  const now = new Date();

  return {
    from: getLocalDateValue(
      new Date(now.getFullYear(), now.getMonth(), 1)
    ),
    to: getLocalDateValue(
      new Date(now.getFullYear(), now.getMonth() + 1, 0)
    ),
  };
}

function Warehouse() {
  const [activeSection, setActiveSection] =
    useState<WarehouseSection>('dashboard');

  const [projects, setProjects] = useState<Project[]>([]);
  const [centers, setCenters] = useState<Center[]>([]);
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);

  const [warehouses, setWarehouses] = useState<WarehouseInfo[]>([]);
  const [warehouseId, setWarehouseId] = useState('');

  const [reorderSettings, setReorderSettings] =
    useState<ReorderSetting[]>([]);

  const initialForecastRange = getCurrentMonthRange();

  const [forecastFrom, setForecastFrom] = useState(
    initialForecastRange.from
  );
  const [forecastTo, setForecastTo] = useState(
    initialForecastRange.to
  );

  const [forecastLines, setForecastLines] = useState<ForecastLine[]>([]);
  const [incompleteAnalysis, setIncompleteAnalysis] =
    useState<IncompleteAnalysis[]>([]);

  const [forecastLoading, setForecastLoading] = useState(false);
  const [forecastError, setForecastError] = useState('');
  const [forecastLoaded, setForecastLoaded] = useState(false);

  const [projectId, setProjectId] = useState('');
  const [centerId, setCenterId] = useState('');

  const [projectLoading, setProjectLoading] = useState(true);
  const [centerLoading, setCenterLoading] = useState(false);
  const [ingredientLoading, setIngredientLoading] = useState(false);
  const [warehouseLoading, setWarehouseLoading] = useState(false);
  const [reorderLoading, setReorderLoading] = useState(false);
  const [reorderSaving, setReorderSaving] = useState(false);

  const [projectError, setProjectError] = useState('');
  const [centerError, setCenterError] = useState('');
  const [ingredientError, setIngredientError] = useState('');
  const [warehouseError, setWarehouseError] = useState('');
  const [reorderError, setReorderError] = useState('');
  const [reorderMessage, setReorderMessage] = useState('');

  const [searchText, setSearchText] = useState('');
  const [importedRows, setImportedRows] = useState<ImportedRow[]>([]);
  const [importMessage, setImportMessage] = useState('');
  const [isReading, setIsReading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // دریافت پروژه‌های مجاز
  useEffect(() => {
    let cancelled = false;

    async function loadProjects() {
      setProjectLoading(true);
      setProjectError('');

      try {
        const response = await apiFetch('/api/projects');

        if (!response.ok) {
          throw new Error('دریافت فهرست پروژه‌ها با خطا مواجه شد.');
        }

        const data = await response.json();

        if (data.status !== 'success' || !Array.isArray(data.projects)) {
          throw new Error('ساختار پاسخ پروژه‌ها معتبر نیست.');
        }

        const allowedProjectIds = ['1', '2'];

        const loadedProjects: Project[] = data.projects
          .filter((item: { id: number | string }) =>
            allowedProjectIds.includes(String(item.id))
          )
          .map(
            (item: { id: number | string; project_name: string }) => ({
              id: String(item.id),
              project_name: item.project_name,
            })
          );

        if (!cancelled) {
          setProjects(loadedProjects);
          setProjectId((currentId) =>
            loadedProjects.some((item) => item.id === currentId)
              ? currentId
              : loadedProjects[0]?.id ?? ''
          );
        }
      } catch (error) {
        if (!cancelled) {
          setProjects([]);
          setProjectId('');
          setProjectError(
            error instanceof Error
              ? error.message
              : 'ارتباط با سرویس پروژه‌ها برقرار نشد.'
          );
        }
      } finally {
        if (!cancelled) setProjectLoading(false);
      }
    }

    loadProjects();

    return () => {
      cancelled = true;
    };
  }, []);


  // دریافت مراکز فعال پروژه
  useEffect(() => {
    let cancelled = false;

    const loadCenters = async () => {
      if (!projectId) {
        setCenters([]);
        setCenterId('');
        setCenterLoading(false);
        return;
      }

      setCenterLoading(true);
      setCenterError('');
      setCenters([]);
      setCenterId('');

      try {
        const response = await apiFetch(
          `/api/projects/${encodeURIComponent(projectId)}/centers`
        );

        if (!response.ok) {
          throw new Error('دریافت مراکز پروژه با خطا مواجه شد.');
        }

        const data = await response.json();

        if (
          data.status !== 'success' ||
          !Array.isArray(data.centers)
        ) {
          throw new Error('ساختار پاسخ مراکز معتبر نیست.');
        }

        const loadedCenters: Center[] = data.centers
          .filter(
            (item: Center) => item.is_active !== false
          )
          .map((item: Center) => ({
            id: String(item.id),
            project_id: String(item.project_id),
            center_name: item.center_name,
            is_active: item.is_active,
          }));

        if (!cancelled) {
          setCenters(loadedCenters);
          setCenterId(loadedCenters[0]?.id ?? '');
        }
      } catch (error) {
        if (!cancelled) {
          setCenters([]);
          setCenterId('');
          setCenterError(
            error instanceof Error
              ? error.message
              : 'ارتباط با سرویس مراکز برقرار نشد.'
          );
        }
      } finally {
        if (!cancelled) {
          setCenterLoading(false);
        }
      }
    };

    loadCenters();

    return () => {
      cancelled = true;
    };
  }, [projectId]);



  // دریافت مواد اولیه پروژه
  useEffect(() => {
    let cancelled = false;

    const loadIngredients = async () => {
      if (!projectId) {
        setIngredients([]);
        setIngredientError('');
        setIngredientLoading(false);
        return;
      }

      setIngredientLoading(true);
      setIngredientError('');
      setIngredients([]);

      try {
        const response = await apiFetch(
          `/api/projects/${encodeURIComponent(projectId)}/ingredients`
        );

        if (!response.ok) {
          throw new Error(
            'دریافت فهرست مواد اولیه با خطا مواجه شد.'
          );
        }

        const data = await response.json();

        if (
          data.status !== 'success' ||
          !Array.isArray(data.ingredients)
        ) {
          throw new Error(
            'ساختار پاسخ مواد اولیه معتبر نیست.'
          );
        }

        const loadedIngredients: Ingredient[] = data.ingredients
          .filter(
            (item: Ingredient) =>
              item.is_active !== false &&
              String(item.project_id) === String(projectId)
          )
          .map((item: Ingredient) => ({
            id: String(item.id),
            project_id: String(item.project_id),
            ingredient_code: item.ingredient_code,
            ingredient_name: item.ingredient_name,
            unit: item.unit,
            description: item.description,
            is_active: item.is_active,
          }));

        if (!cancelled) {
          setIngredients(loadedIngredients);
        }
      } catch (error) {
        if (!cancelled) {
          setIngredients([]);
          setIngredientError(
            error instanceof Error
              ? error.message
              : 'ارتباط با سرویس مواد اولیه برقرار نشد.'
          );
        }
      } finally {
        if (!cancelled) {
          setIngredientLoading(false);
        }
      }
    };

    loadIngredients();

    return () => {
      cancelled = true;
    };
  }, [projectId]);

  // دریافت انبار متناظر با پروژه و مرکز
  useEffect(() => {
    let cancelled = false;

    async function loadWarehouse() {
      if (!projectId || !centerId) {
        setWarehouses([]);
        setWarehouseId('');
        setReorderSettings([]);
        return;
      }

      setWarehouseLoading(true);
      setWarehouseError('');
      setWarehouseId('');
      setWarehouses([]);
      setReorderSettings([]);

      try {
        const params = new URLSearchParams({
          project_id: projectId,
          center_id: centerId,
        });

        const response = await apiFetch(
          `/api/warehouses?${params.toString()}`
        );

        if (!response.ok) {
          throw new Error('دریافت اطلاعات انبار با خطا مواجه شد.');
        }

        const data = await response.json();

        if (
          data.status !== 'success' ||
          !Array.isArray(data.warehouses)
        ) {
          throw new Error('ساختار پاسخ انبارها معتبر نیست.');
        }

        const loadedWarehouses: WarehouseInfo[] = data.warehouses.map(
          (item: WarehouseInfo) => ({
            ...item,
            id: String(item.id),
            project_id: String(item.project_id),
            center_id: String(item.center_id),
          })
        );

        if (!cancelled) {
          setWarehouses(loadedWarehouses);
          setWarehouseId(loadedWarehouses[0]?.id ?? '');

          if (loadedWarehouses.length === 0) {
            setWarehouseError(
              'برای مرکز انتخاب‌شده انبار فعالی تعریف نشده است.'
            );
          }
        }
      } catch (error) {
        if (!cancelled) {
          setWarehouses([]);
          setWarehouseId('');
          setWarehouseError(
            error instanceof Error
              ? error.message
              : 'ارتباط با سرویس انبار برقرار نشد.'
          );
        }
      } finally {
        if (!cancelled) setWarehouseLoading(false);
      }
    }

    loadWarehouse();

    return () => {
      cancelled = true;
    };
  }, [projectId, centerId]);

  // دریافت تنظیمات نقطه سفارش انبار
  useEffect(() => {
    let cancelled = false;

    async function loadReorderSettings() {
      if (!warehouseId) {
        setReorderSettings([]);
        return;
      }

      setReorderLoading(true);
      setReorderError('');
      setReorderMessage('');

      try {
        const response = await apiFetch(
          `/api/warehouses/${encodeURIComponent(warehouseId)}/reorder-settings`
        );

        if (!response.ok) {
          throw new Error('دریافت تنظیمات نقطه سفارش با خطا مواجه شد.');
        }

        const data = await response.json();

        if (
          data.status !== 'success' ||
          !Array.isArray(data.settings)
        ) {
          throw new Error('ساختار پاسخ تنظیمات نقطه سفارش معتبر نیست.');
        }

        const loadedSettings: ReorderSetting[] = data.settings.map(
          (item: ReorderSetting) => ({
            ...item,
            ingredient_id: String(item.ingredient_id),
            reorder_point: Number(item.reorder_point ?? 0),
            safety_stock_percent: Number(
              item.safety_stock_percent ?? 5
            ),
          })
        );

        if (!cancelled) setReorderSettings(loadedSettings);
      } catch (error) {
        if (!cancelled) {
          setReorderSettings([]);
          setReorderError(
            error instanceof Error
              ? error.message
              : 'خطا در دریافت تنظیمات نقطه سفارش.'
          );
        }
      } finally {
        if (!cancelled) setReorderLoading(false);
      }
    }

    loadReorderSettings();

    return () => {
      cancelled = true;
    };
  }, [warehouseId]);

  // دریافت پیش‌بینی نیاز مواد اولیه
  useEffect(() => {
    let cancelled = false;

    async function loadForecast() {
      if (
        activeSection !== 'forecast' ||
        !warehouseId ||
        !forecastFrom ||
        !forecastTo
      ) {
        return;
      }

      if (forecastFrom > forecastTo) {
        setForecastError('تاریخ شروع نباید بعد از تاریخ پایان باشد.');
        setForecastLines([]);
        setIncompleteAnalysis([]);
        setForecastLoaded(false);
        return;
      }

      setForecastLoading(true);
      setForecastError('');
      setForecastLoaded(false);
      setForecastLines([]);
      setIncompleteAnalysis([]);

      try {
        const params = new URLSearchParams({
          warehouse_id: warehouseId,
          from: forecastFrom,
          to: forecastTo,
        });

        const response = await apiFetch(
          `/api/operations/forecast?${params.toString()}`
        );

        const data = await response.json();

        if (!response.ok || data.status !== 'success') {
          throw new Error(
            data.message || 'دریافت پیش‌بینی نیاز مواد اولیه انجام نشد.'
          );
        }

        if (!Array.isArray(data.lines)) {
          throw new Error('ساختار اطلاعات پیش‌بینی معتبر نیست.');
        }

        if (!cancelled) {
          setForecastLines(
            data.lines.map((item: ForecastLine) => ({
              ...item,
              standard_quantity: Number(item.standard_quantity ?? 0),
              procurement_requirement: Number(
                item.procurement_requirement ?? 0
              ),
              available_stock: Number(item.available_stock ?? 0),
              usable_stock: Number(item.usable_stock ?? 0),
              procurement_shortfall: Number(
                item.procurement_shortfall ?? 0
              ),
            }))
          );

          setIncompleteAnalysis(
            Array.isArray(data.incomplete_analysis)
              ? data.incomplete_analysis
              : []
          );

          setForecastLoaded(true);
        }
      } catch (error) {
        if (!cancelled) {
          setForecastError(
            error instanceof Error
              ? error.message
              : 'خطا در دریافت اطلاعات پیش‌بینی.'
          );
        }
      } finally {
        if (!cancelled) {
          setForecastLoading(false);
        }
      }
    }

    loadForecast();

    return () => {
      cancelled = true;
    };
  }, [
    activeSection,
    warehouseId,
    forecastFrom,
    forecastTo,
  ]);

  const activeProject = projects.find(
    (project) => project.id === projectId
  );

  const activeCenter = centers.find(
    (center) => center.id === centerId
  );

  const activeWarehouse = warehouses.find(
    (warehouse) => warehouse.id === warehouseId
  );

  const activeTitle =
    sections.find((section) => section.id === activeSection)?.title ??
    'مدیریت انبار';

  const filteredIngredients = useMemo(() => {
    const query = searchText.trim().toLowerCase();

    if (!query) return ingredients;

    return ingredients.filter(
      (item) =>
        item.ingredient_name.toLowerCase().includes(query) ||
        item.ingredient_code.toLowerCase().includes(query)
    );
  }, [ingredients, searchText]);

  const filteredImportedRows = useMemo(() => {
    const query = searchText.trim().toLowerCase();

    if (!query) return importedRows;

    return importedRows.filter(
      (row) =>
        row.name.toLowerCase().includes(query) ||
        row.code.toLowerCase().includes(query)
    );
  }, [importedRows, searchText]);

  const filteredReorderSettings = useMemo(() => {
    const query = searchText.trim().toLowerCase();

    if (!query) return reorderSettings;

    return reorderSettings.filter(
      (item) =>
        item.ingredient_name.toLowerCase().includes(query) ||
        item.ingredient_code.toLowerCase().includes(query)
    );
  }, [reorderSettings, searchText]);

  const showingExcelPreview = importedRows.length > 0;

  function handleProjectChange(value: string) {
    setProjectId(value);
    setImportedRows([]);
    setSearchText('');
    setImportMessage('');
    setCenterError('');
    setIngredientError('');
    setWarehouseError('');
    setReorderError('');
    setReorderMessage('');
  }

  function updateReorderSetting(
    ingredientId: string,
    field: 'reorder_point' | 'safety_stock_percent',
    value: string
  ) {
    const normalized = toEnglishDigits(value);
    const parsed = normalized === '' ? 0 : Number(normalized);

    if (!Number.isFinite(parsed) || parsed < 0) return;

    if (
      field === 'safety_stock_percent' &&
      parsed > 100
    ) {
      return;
    }

    setReorderSettings((current) =>
      current.map((item) =>
        item.ingredient_id === ingredientId
          ? { ...item, [field]: parsed }
          : item
      )
    );

    setReorderMessage('');
  }

  async function saveReorderSettings() {
    if (!warehouseId) {
      setReorderError('انبار معتبری برای ذخیره انتخاب نشده است.');
      return;
    }

    if (reorderSettings.length === 0) {
      setReorderError('تنظیمی برای ذخیره وجود ندارد.');
      return;
    }

    const invalidSetting = reorderSettings.find(
      (item) =>
        !Number.isFinite(item.reorder_point) ||
        item.reorder_point < 0 ||
        !Number.isFinite(item.safety_stock_percent) ||
        item.safety_stock_percent < 0 ||
        item.safety_stock_percent > 100
    );

    if (invalidSetting) {
      setReorderError(
        `مقادیر واردشده برای ${invalidSetting.ingredient_name} معتبر نیست.`
      );
      return;
    }

    setReorderSaving(true);
    setReorderError('');
    setReorderMessage('');

    try {
      const response = await apiFetch(
        `/api/warehouses/${encodeURIComponent(warehouseId)}/reorder-settings`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            settings: reorderSettings.map((item) => ({
              ingredient_id: Number(item.ingredient_id),
              reorder_point: item.reorder_point,
              safety_stock_percent: item.safety_stock_percent,
            })),
          }),
        }
      );

      const data = await response.json();

      if (!response.ok || data.status !== 'success') {
        throw new Error(
          data.message || 'ذخیره تنظیمات نقطه سفارش انجام نشد.'
        );
      }

      setReorderMessage(
        data.message || 'تنظیمات نقطه سفارش با موفقیت ذخیره شد.'
      );
    } catch (error) {
      setReorderError(
        error instanceof Error
          ? error.message
          : 'خطا در ذخیره تنظیمات نقطه سفارش.'
      );
    } finally {
      setReorderSaving(false);
    }
  }

  function downloadTemplate() {
    const worksheet = XLSX.utils.aoa_to_sheet([
      excelHeaders,
      ['ING-001', 'نمونه کالا', 'کیلوگرم', 0],
    ]);

    worksheet['!cols'] = [
      { wch: 18 },
      { wch: 35 },
      { wch: 18 },
      { wch: 24 },
    ];

    const workbook = XLSX.utils.book_new();
    workbook.Workbook = workbook.Workbook || {};
    workbook.Workbook.Views = [{ RTL: true }];

    XLSX.utils.book_append_sheet(
      workbook,
      worksheet,
      'قالب موجودی'
    );

    XLSX.writeFile(
      workbook,
      'قالب_ورود_اطلاعات_انبار.xlsx'
    );
  }

  function exportPreview() {
    const rowsToExport = showingExcelPreview
      ? filteredImportedRows.map((row) => [
          row.code,
          row.name,
          row.unit,
          row.quantity,
        ])
      : filteredIngredients.map((item) => [
          item.ingredient_code,
          item.ingredient_name,
          item.unit,
          '',
        ]);

    if (rowsToExport.length === 0) {
      setImportMessage('اطلاعاتی برای خروجی گرفتن وجود ندارد.');
      return;
    }

    const worksheet = XLSX.utils.aoa_to_sheet([
      excelHeaders,
      ...rowsToExport,
    ]);

    worksheet['!cols'] = [
      { wch: 18 },
      { wch: 35 },
      { wch: 18 },
      { wch: 24 },
    ];

    const workbook = XLSX.utils.book_new();
    workbook.Workbook = workbook.Workbook || {};
    workbook.Workbook.Views = [{ RTL: true }];

    XLSX.utils.book_append_sheet(
      workbook,
      worksheet,
      'اطلاعات انبار'
    );

    XLSX.writeFile(
      workbook,
      showingExcelPreview
        ? 'پیش_نمایش_اطلاعات_انبار.xlsx'
        : 'فهرست_مواد_اولیه.xlsx'
    );
  }

  async function handleExcelImport(
    event: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = event.target.files?.[0];

    if (!file) return;

    setIsReading(true);
    setImportMessage('');
    setImportedRows([]);

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheetName = workbook.SheetNames[0];

      if (!firstSheetName) {
        throw new Error('فایل اکسل فاقد برگه اطلاعات است.');
      }

      const worksheet = workbook.Sheets[firstSheetName];

      const rawRows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
        header: 1,
        defval: '',
        raw: false,
      });

      if (rawRows.length < 2) {
        throw new Error('فایل انتخاب‌شده فاقد اطلاعات است.');
      }

      const headerRow = rawRows[0].map((value) =>
        String(value ?? '').trim()
      );

      const missingHeaders = excelHeaders.filter(
        (header) => !headerRow.includes(header)
      );

      if (missingHeaders.length > 0) {
        throw new Error(
          `ستون‌های زیر در فایل وجود ندارند: ${missingHeaders.join('، ')}`
        );
      }

      const indexes = excelHeaders.map((header) =>
        headerRow.indexOf(header)
      );

      const parsedRows: ImportedRow[] = rawRows
        .slice(1)
        .filter((row) =>
          row.some((value) => String(value ?? '').trim())
        )
        .map((row) => {
          const code = String(row[indexes[0]] ?? '').trim();
          const name = String(row[indexes[1]] ?? '').trim();
          const unit = String(row[indexes[2]] ?? '').trim();

          const rawQuantity = toEnglishDigits(
            String(row[indexes[3]] ?? '').trim()
          );

          const quantity =
            rawQuantity === '' ? '' : Number(rawQuantity);

          const errors: string[] = [];

          if (!code) errors.push('کد کالا وارد نشده است.');
          if (!name) errors.push('نام کالا وارد نشده است.');
          if (!unit) errors.push('واحد کالا وارد نشده است.');

          if (
            quantity === '' ||
            !Number.isFinite(quantity) ||
            quantity < 0
          ) {
            errors.push('مقدار موجودی معتبر نیست.');
          }

          return {
            code,
            name,
            unit,
            quantity:
              typeof quantity === 'number' &&
              Number.isFinite(quantity)
                ? quantity
                : '',
            errors,
          };
        });

      const codeCounts = new Map<string, number>();

      parsedRows.forEach((row) => {
        if (row.code) {
          codeCounts.set(
            row.code,
            (codeCounts.get(row.code) ?? 0) + 1
          );
        }
      });

      parsedRows.forEach((row) => {
        if (row.code && (codeCounts.get(row.code) ?? 0) > 1) {
          row.errors.push('کد کالا در فایل تکراری است.');
        }
      });

      if (parsedRows.length === 0) {
        throw new Error('هیچ ردیف اطلاعاتی قابل خواندن نیست.');
      }

      setImportedRows(parsedRows);

      const errors = parsedRows.filter(
        (row) => row.errors.length > 0
      ).length;

      setImportMessage(
        `تعداد ${parsedRows.length} ردیف خوانده شد؛ ${errors} ردیف دارای خطا است.`
      );
    } catch (error) {
      setImportedRows([]);
      setImportMessage(
        error instanceof Error
          ? error.message
          : 'خواندن فایل اکسل با خطا مواجه شد.'
      );
    } finally {
      setIsReading(false);

      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  }

  const validCount = importedRows.filter(
    (row) => row.errors.length === 0
  ).length;

  const errorCount = importedRows.length - validCount;

  return (
    <div className="warehouse-page" dir="rtl">
      <section className="warehouse-heading">
        <div className="warehouse-heading-title">
          <div className="warehouse-heading-icon">▥</div>
          <div>
            <h1>مدیریت انبار</h1>
            <p>
              مدیریت موجودی، تأمین و گردش مواد اولیه مراکز طبخ
            </p>
          </div>
        </div>

        <span className="warehouse-version">ماژول انبار</span>
      </section>

      <section className="warehouse-context">
        <div className="warehouse-context-title">
          <strong>محدوده عملیاتی انبار</strong>
          <small>پروژه و مرکز طبخ موردنظر را انتخاب کنید.</small>
        </div>

        <div className="warehouse-selects">
          <label>
            <span>پروژه</span>
            <select
              value={projectId}
              disabled={projectLoading || projects.length === 0}
              onChange={(event) =>
                handleProjectChange(event.target.value)
              }
            >
              {projectLoading && (
                <option value="">در حال دریافت پروژه‌ها...</option>
              )}

              {!projectLoading && projects.length === 0 && (
                <option value="">پروژه‌ای یافت نشد</option>
              )}

              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.project_name}
                </option>
              ))}
            </select>
          </label>

          <label>
            <span>مرکز طبخ</span>
            <select
              value={centerId}
              disabled={centerLoading || centers.length === 0}
              onChange={(event) => {
                setCenterId(event.target.value);
                setImportedRows([]);
                setImportMessage('');
                setSearchText('');
              }}
            >
              {centerLoading && (
                <option value="">در حال دریافت مراکز...</option>
              )}

              {!centerLoading && centers.length === 0 && (
                <option value="">مرکزی برای این پروژه یافت نشد</option>
              )}

              {centers.map((center) => (
                <option key={center.id} value={center.id}>
                  {center.center_name}
                </option>
              ))}
            </select>
          </label>
        </div>

        {projectError && (
          <div className="warehouse-import-message">
            خطا در دریافت پروژه‌ها: {projectError}
          </div>
        )}

        {centerError && (
          <div className="warehouse-import-message">
            خطا در دریافت مراکز: {centerError}
          </div>
        )}

        {warehouseError && (
          <div className="warehouse-import-message">
            {warehouseError}
          </div>
        )}

        {warehouseLoading && (
          <div className="warehouse-import-message">
            در حال شناسایی انبار مرکز انتخاب‌شده...
          </div>
        )}

      {activeWarehouse && (
  <div className="warehouse-import-summary">
    <span>
      انبار: {activeCenter?.center_name ?? '—'}
    </span>
    <span>
      کد انبار: {activeWarehouse.warehouse_code}
    </span>
  </div>
)}
      </section>

      <section className="warehouse-layout">
        <aside className="warehouse-navigation">
          <div className="warehouse-navigation-title">
            بخش‌های انبار
          </div>

          {sections.map((section) => (
            <button
              key={section.id}
              type="button"
              className={
                activeSection === section.id
                  ? 'warehouse-nav-item active'
                  : 'warehouse-nav-item'
              }
              onClick={() => {
                setActiveSection(section.id);
                setSearchText('');
              }}
            >
              <span className="warehouse-nav-icon">
                {section.icon}
              </span>
              <span>{section.title}</span>
              <span className="warehouse-nav-arrow">‹</span>
            </button>
          ))}
        </aside>

        <main className="warehouse-main">
          <div className="warehouse-main-heading">
            <div>
              <h2>{activeTitle}</h2>
              <p>
                {activeProject?.project_name ?? '—'} ·{' '}
                {activeCenter?.center_name ?? '—'}
              </p>
            </div>

            <span className="warehouse-status">
              {activeWarehouse ? 'متصل به انبار' : 'در انتظار اتصال انبار'}
            </span>
          </div>

          {activeSection === 'dashboard' && (
            <>
              <div className="warehouse-stats">
                {[
                  {
                    title: 'مواد اولیه فعال',
                    value: formatNumber(ingredients.length),
                    note: 'اقلام ثبت‌شده در پروژه',
                    icon: '▥',
                    color: 'red',
                  },
                  {
                    title: 'تنظیمات نقطه سفارش',
                    value: formatNumber(reorderSettings.length),
                    note: 'تنظیمات دریافت‌شده از انبار',
                    icon: '⚙',
                    color: 'orange',
                  },
                  {
                    title: 'انبار انتخاب‌شده',
                    value: activeWarehouse ? 'فعال' : '—',
                    note: activeWarehouse?.warehouse_code ?? 'انبار شناسایی نشده',
                    icon: '▦',
                    color: 'blue',
                  },
                  {
                    title: 'ذخیره احتیاطی پیش‌فرض',
                    value: '۵٪',
                    note: 'مقدار اولیه تنظیمات مواد',
                    icon: '◷',
                    color: 'green',
                  },
                ].map((item) => (
                  <div className="warehouse-stat-card" key={item.title}>
                    <div className="warehouse-stat-top">
                      <span>{item.title}</span>
                      <span className={`warehouse-stat-icon ${item.color}`}>
                        {item.icon}
                      </span>
                    </div>
                    <strong>{item.value}</strong>
                    <small>{item.note}</small>
                  </div>
                ))}
              </div>

              <div className="warehouse-panel">
                <div className="warehouse-panel-heading">
                  <div>
                    <h3>وضعیت انبار مرکز انتخاب‌شده</h3>
                    <p>
                      اطلاعات پایه و تنظیمات انبار مرکز انتخاب‌شده
                    </p>
                  </div>
                </div>

                <div className="warehouse-dashboard-info">
                  <div>
                    <span>پروژه</span>
                    <strong>{activeProject?.project_name ?? '—'}</strong>
                  </div>
                  <div>
                    <span>مرکز طبخ</span>
                    <strong>{activeCenter?.center_name ?? '—'}</strong>
                  </div>
                  <div>
                    <span>نام انبار</span>
                    <strong>{activeWarehouse?.warehouse_code ?? '—'}</strong>
                  </div>
                  <div>
                    <span>تعداد مواد اولیه</span>
                    <strong>{formatNumber(ingredients.length)}</strong>
                  </div>
                </div>

                <div className="warehouse-empty">
                  <span className="warehouse-empty-icon">▥</span>
                  <strong>موجودی اولیه تمام مواد صفر است</strong>
<p>
  موجودی واقعی پس از انجام انبارگردانی و ورود فایل اکسل ثبت خواهد شد.
  پیش‌بینی نیاز مواد اولیه بر اساس برنامه غذایی و آنالیز غذاها محاسبه می‌شود.
</p>
                  <button
                    className="warehouse-primary-button"
                    onClick={() => setActiveSection('reorder')}
                  >
                    ورود به تنظیمات نقطه سفارش
                  </button>
                </div>
              </div>
            </>
          )}

          {activeSection === 'inventory' && (
            <div className="warehouse-panel">
              <div className="warehouse-panel-heading">
                <div>
                  <h3>موجودی و گردش کالا</h3>
                  <p>
                    فهرست مواد اولیه پروژه و اطلاعات موجودی مرکز انتخاب‌شده
                  </p>
                </div>

                <button
                  className="warehouse-outline-button"
                  onClick={exportPreview}
                >
                  ↓ خروجی اکسل
                </button>
              </div>

              <div className="warehouse-toolbar">
                <input
                  type="search"
                  placeholder="جست‌وجو بر اساس کد یا نام کالا..."
                  value={searchText}
                  onChange={(event) => setSearchText(event.target.value)}
                />

                <button
                  className="warehouse-primary-button"
                  onClick={() => fileInputRef.current?.click()}
                >
                  ↑ ورود اطلاعات از اکسل
                </button>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls"
                  hidden
                  onChange={handleExcelImport}
                />
              </div>

              <div className="warehouse-excel-tools">
                <button
                  className="warehouse-text-button"
                  onClick={downloadTemplate}
                >
                  دانلود قالب استاندارد اکسل
                </button>
                <span>
                  ورود فایل در این مرحله فقط برای پیش‌نمایش و کنترل اطلاعات است.
ثبت موجودی واقعی پس از تأیید انبارگردانی انجام خواهد شد.
                </span>
              </div>

              {ingredientLoading && (
                <div className="warehouse-import-message">
                  در حال دریافت مواد اولیه پروژه...
                </div>
              )}

              {ingredientError && (
                <div className="warehouse-import-message">
                  خطا در دریافت مواد اولیه: {ingredientError}
                </div>
              )}

              {importMessage && (
                <div className="warehouse-import-message">
                  {isReading ? 'در حال خواندن فایل...' : importMessage}
                </div>
              )}

              {showingExcelPreview && (
                <div className="warehouse-import-summary">
                  <span>کل ردیف‌ها: {formatNumber(importedRows.length)}</span>
                  <span className="valid">
                    صحیح: {formatNumber(validCount)}
                  </span>
                  <span className="invalid">
                    دارای خطا: {formatNumber(errorCount)}
                  </span>
                  <button
                    className="warehouse-text-button"
                    onClick={() => {
                      setImportedRows([]);
                      setImportMessage('');
                      setSearchText('');
                    }}
                  >
                    بازگشت به فهرست مواد اولیه
                  </button>
                </div>
              )}

              {!showingExcelPreview &&
                !ingredientLoading &&
                !ingredientError && (
                  <div className="warehouse-import-summary">
                    <span>
                      تعداد مواد اولیه فعال پروژه: {formatNumber(ingredients.length)}
                    </span>
                    <span>
                      فهرست مواد اولیه از دیتابیس دریافت شده است.
                    </span>
                  </div>
                )}

              <div className="warehouse-table-wrapper">
                <table className="warehouse-table">
                  <thead>
                    <tr>
                      <th>ردیف</th>
                      <th>کد کالا</th>
                      <th>نام کالا</th>
                      <th>واحد</th>
                      <th>مقدار موجودی اولیه</th>
                      <th>وضعیت کنترل</th>
                    </tr>
                  </thead>

                  <tbody>
                    {showingExcelPreview ? (
                      filteredImportedRows.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="warehouse-table-empty">
                            موردی مطابق جست‌وجوی شما پیدا نشد.
                          </td>
                        </tr>
                      ) : (
                        filteredImportedRows.map((row, index) => (
                          <tr key={`${row.code}-${index}`}>
                            <td>{index + 1}</td>
                            <td><strong>{row.code || '—'}</strong></td>
                            <td>{row.name || '—'}</td>
                            <td>{row.unit || '—'}</td>
                            <td>
                              {row.quantity === '' ? '—' : formatNumber(row.quantity)}
                            </td>
                            <td>
                              {row.errors.length === 0 ? (
                                <span className="warehouse-row-valid">صحیح</span>
                              ) : (
                                <span
                                  className="warehouse-row-invalid"
                                  title={row.errors.join(' | ')}
                                >
                                  {formatNumber(row.errors.length)} خطا
                                </span>
                              )}
                            </td>
                          </tr>
                        ))
                      )
                    ) : ingredientLoading ? (
                      <tr>
                        <td colSpan={6} className="warehouse-table-empty">
                          در حال دریافت اطلاعات...
                        </td>
                      </tr>
                    ) : ingredientError ? (
                      <tr>
                        <td colSpan={6} className="warehouse-table-empty">
                          دریافت اطلاعات با خطا مواجه شد.
                        </td>
                      </tr>
                    ) : filteredIngredients.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="warehouse-table-empty">
                          {ingredients.length > 0
                            ? 'موردی مطابق جست‌وجوی شما پیدا نشد.'
                            : 'برای این پروژه ماده اولیه فعالی ثبت نشده است.'}
                        </td>
                      </tr>
                    ) : (
                      filteredIngredients.map((item, index) => (
                        <tr key={item.id}>
                          <td>{index + 1}</td>
                          <td><strong>{item.ingredient_code}</strong></td>
                          <td>{item.ingredient_name}</td>
                          <td>{item.unit || '—'}</td>
                          <td>{formatNumber(0)}</td>
<td>
  <span className="warehouse-row-valid">
    در انتظار انبارگردانی
  </span>
</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {showingExcelPreview && errorCount > 0 && (
                <div className="warehouse-warning">
                  ردیف‌های دارای خطا نباید وارد فرآیند ثبت شوند.
                  جزئیات خطا با قرار دادن نشانگر روی وضعیت هر ردیف
                  قابل مشاهده است.
                </div>
              )}
            </div>
          )}

          {activeSection === 'reorder' && (
            <div className="warehouse-panel">
              <div className="warehouse-panel-heading">
                <div>
                  <h3>تنظیم نقطه سفارش مواد اولیه</h3>
                  <p>
                    نقطه سفارش و ذخیره احتیاطی برای هر ماده اولیه در انبار
                    مرکز انتخاب‌شده به‌صورت مستقل ذخیره می‌شود.
                  </p>
                </div>

                <button
                  className="warehouse-primary-button"
                  onClick={saveReorderSettings}
                  disabled={
                    reorderSaving ||
                    reorderLoading ||
                    !warehouseId ||
                    reorderSettings.length === 0
                  }
                >
                  {reorderSaving ? 'در حال ذخیره...' : 'ذخیره همه تنظیمات'}
                </button>
              </div>

              <div className="warehouse-reorder-description">
                <div>
                  <strong>نقطه سفارش</strong>
                </div>
                <div>
                  <strong>ذخیره احتیاطی (%)</strong>
                </div>
              </div>

              {activeWarehouse && (
                <div className="warehouse-import-summary">
                  <span>
                    مرکز طبخ: {activeCenter?.center_name ?? '—'}
                  </span>
                  <span>
                    کد انبار: {activeWarehouse.warehouse_code}
                  </span>
                  <span>
                    تعداد مواد اولیه: {formatNumber(reorderSettings.length)}
                  </span>
                </div>
              )}

              <div className="warehouse-toolbar">
                <input
                  type="search"
                  placeholder="جست‌وجوی کد یا نام ماده اولیه..."
                  value={searchText}
                  onChange={(event) => setSearchText(event.target.value)}
                />
              </div>
              {reorderLoading && (
                <div className="warehouse-import-message">
                  در حال دریافت تنظیمات نقطه سفارش...
                </div>
              )}

              {reorderError && (
                <div className="warehouse-warning">
                  {reorderError}
                </div>
              )}

              {reorderMessage && (
                <div className="warehouse-success">
                  {reorderMessage}
                </div>
              )}

              {!warehouseId && !warehouseLoading && (
                <div className="warehouse-empty">
                  <span className="warehouse-empty-icon">⚙</span>
                  <strong>انبار انتخاب‌شده در دسترس نیست</strong>
                  <p>
                    ابتدا پروژه و مرکز دارای انبار فعال را انتخاب کنید.
                  </p>
                </div>
              )}

              {!reorderLoading &&
                warehouseId &&
                !reorderError &&
                reorderSettings.length === 0 && (
                  <div className="warehouse-empty">
                    <span className="warehouse-empty-icon">⚙</span>
                    <strong>تنظیمی برای نمایش وجود ندارد</strong>
                    <p>
                      برای این انبار ماده اولیه فعال یا تنظیم نقطه سفارشی ثبت نشده است.
                    </p>
                  </div>
                )}

              {reorderSettings.length > 0 && (
                <div className="warehouse-table-wrapper">
                  <table className="warehouse-table warehouse-reorder-table">
                    <thead>
                      <tr>
                        <th>ردیف</th>
                        <th>کد ماده</th>
                        <th>نام ماده اولیه</th>
                        <th>واحد پایه</th>
                        <th>نقطه سفارش</th>
                        <th>ذخیره احتیاطی (%)</th>
                        <th>وضعیت واحد</th>
                      </tr>
                    </thead>

                    <tbody>
                      {filteredReorderSettings.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="warehouse-table-empty">
                            موردی مطابق جست‌وجوی شما پیدا نشد.
                          </td>
                        </tr>
                      ) : (
                        filteredReorderSettings.map((item, index) => (
                          <tr key={item.ingredient_id}>
                            <td>{index + 1}</td>
                            <td>
                              <strong>{item.ingredient_code}</strong>
                            </td>
                            <td>{item.ingredient_name}</td>
                            <td>{item.base_unit || '—'}</td>
                            <td>
                              <input
                                className="warehouse-number-input"
                                type="number"
                                min="0"
                                step="0.001"
                                value={item.reorder_point}
                                disabled={reorderSaving || reorderLoading}
                                onChange={(event) =>
                                  updateReorderSetting(
                                    item.ingredient_id,
                                    'reorder_point',
                                    event.target.value
                                  )
                                }
                              />
                            </td>
                            <td>
                              <input
                                className="warehouse-number-input"
                                type="number"
                                min="0"
                                max="100"
                                step="0.5"
                                value={item.safety_stock_percent}
                                disabled={reorderSaving || reorderLoading}
                                onChange={(event) =>
                                  updateReorderSetting(
                                    item.ingredient_id,
                                    'safety_stock_percent',
                                    event.target.value
                                  )
                                }
                              />
                            </td>
                            <td>
                              {item.unit_status === 'verified' ? (
                                <span className="warehouse-row-valid">
                                  تأییدشده
                                </span>
                              ) : (
                                <span
                                  className="warehouse-row-invalid"
                                  title="این ماده تا تأیید واحد پایه نباید وارد محاسبات مصرف و پیش‌بینی شود."
                                >
                                  نیازمند بررسی
                                </span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="warehouse-reorder-footer">
                <span>
                  تغییرات فقط پس از انتخاب «ذخیره همه تنظیمات» در دیتابیس ثبت می‌شوند.
                </span>
                <button
                  className="warehouse-primary-button"
                  onClick={saveReorderSettings}
                  disabled={
                    reorderSaving ||
                    reorderLoading ||
                    !warehouseId ||
                    reorderSettings.length === 0
                  }
                >
                  {reorderSaving ? 'در حال ذخیره...' : 'ذخیره تنظیمات'}
                </button>
              </div>
            </div>
          )}

          {activeSection === 'forecast' && (
            <div className="warehouse-panel">
              <div className="warehouse-panel-heading">
                <div>
                  <h3>پیش‌بینی نیاز مواد اولیه</h3>
                  <p>
                    محاسبه نیاز مواد بر اساس برنامه غذایی نهایی‌شده،
                    آنالیز غذاها و موجودی انبار
                  </p>
                </div>
              </div>

        
<div className="warehouse-toolbar">
  <label>
    از تاریخ
    <DatePicker
      value={
        forecastFrom
          ? new DateObject({
              date: forecastFrom,
              calendar: gregorian,
            }).convert(persian, persian_fa)
          : null
      }
      calendar={persian}
      locale={persian_fa}
      calendarPosition="bottom-right"
      format="YYYY/MM/DD"
      onChange={(date) => {
        if (!date) {
          setForecastFrom('');
          return;
        }

        const gregorianDate = date.convert(gregorian);
        setForecastFrom(gregorianDate.format('YYYY-MM-DD'));
      }}
    />
  </label>

  <label>
    تا تاریخ
    <DatePicker
      value={
        forecastTo
          ? new DateObject({
              date: forecastTo,
              calendar: gregorian,
            }).convert(persian, persian_fa)
          : null
      }
      calendar={persian}
      locale={persian_fa}
      calendarPosition="bottom-right"
      format="YYYY/MM/DD"
      onChange={(date) => {
        if (!date) {
          setForecastTo('');
          return;
        }

        const gregorianDate = date.convert(gregorian);
        setForecastTo(gregorianDate.format('YYYY-MM-DD'));
      }}
    />
  </label>
</div>

{warehouseId && forecastLoaded && !forecastLoading && (
  <div className="warehouse-toolbar">
    <button
      className="warehouse-primary-button"
      disabled={
        forecastLines.filter(
          (item) => item.procurement_shortfall > 0
        ).length === 0
      }
      onClick={() => {
        setActiveSection('purchases');
      }}
    >
      انتقال اقلام کسری به درخواست خرید
    </button>
  </div>
)}
              {!warehouseId && (
                <div className="warehouse-warning">
                  ابتدا پروژه و مرکز دارای انبار فعال را انتخاب کنید.
                </div>
              )}

              {forecastError && (
                <div className="warehouse-warning">
                  {forecastError}
                </div>
              )}

              {forecastLoading && (
                <div className="warehouse-import-message">
                  در حال محاسبه نیاز مواد اولیه...
                </div>
              )}

              {forecastLoaded && !forecastLoading && (
                <>
                  <div className="warehouse-stats">
  {[
    {
      title: 'مواد دارای نیاز',
      value: forecastLines.length,
    },
    {
      title: 'اقلام دارای کسری',
      value: forecastLines.filter(
        (item) => item.procurement_shortfall > 0
      ).length,
    },
    {
      title: 'اقلام بدون کسری',
      value: forecastLines.filter(
        (item) => item.procurement_shortfall <= 0
      ).length,
    },
    {
      title: 'موارد نیازمند بررسی',
      value: incompleteAnalysis.length,
    },
  ].map((item) => (
    <div
      className="warehouse-stat-card"
      key={item.title}
    >
      <div className="warehouse-stat-top">
        <span>{item.title}</span>
      </div>
      <strong>{formatNumber(item.value)}</strong>
    </div>
  ))}
</div>

                  <div className="warehouse-import-summary">
                    <span>
                      تعداد مواد دارای محاسبه:
                      {' '}
                      {formatNumber(forecastLines.length)}
                    </span>
                    <span>
                      موارد نیازمند بررسی:
                      {' '}
                      {formatNumber(incompleteAnalysis.length)}
                    </span>
                  </div>

                  <div className="warehouse-table-wrapper">
                    <table className="warehouse-table">
                      <thead>
                        <tr>
                          <th>ردیف</th>
                          <th>کد ماده</th>
                          <th>نام ماده اولیه</th>
                          <th>واحد</th>
                          <th>نیاز تأمین</th>
                          <th>موجودی انبار</th>
                          <th>موجودی قابل استفاده</th>
                          <th>کسری تأمین</th>
                        </tr>
                      </thead>

                      <tbody>
                        {forecastLines.length === 0 ? (
                          <tr>
                            <td
                              colSpan={8}
                              className="warehouse-table-empty"
                            >
                              برای بازه انتخاب‌شده نیاز قابل محاسبه‌ای
                              پیدا نشد.
                            </td>
                          </tr>
                        ) : (
                          forecastLines.map((item, index) => (
                            <tr key={item.ingredient_id}>
                              <td>{index + 1}</td>
                              <td>
                                <strong>
                                  {item.ingredient_code || '—'}
                                </strong>
                              </td>
                              <td>{item.ingredient_name}</td>
                              <td>
                                {item.base_unit || item.unit || '—'}
                              </td>
                              <td>
                                {formatNumber(
                                  item.procurement_requirement
                                )}
                              </td>
                              <td>
                                {formatNumber(item.available_stock)}
                              </td>
                              <td>
                                {formatNumber(item.usable_stock)}
                              </td>
                              <td>
                                {item.procurement_shortfall > 0 ? (
                                  <span className="warehouse-row-invalid">
                                    {formatNumber(
                                      item.procurement_shortfall
                                    )}
                                  </span>
                                ) : (
                                  <span className="warehouse-row-valid">
                                    بدون کسری
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  {incompleteAnalysis.length > 0 && (
                    <div className="warehouse-panel">
                      <div className="warehouse-panel-heading">
                        <div>
                          <h3>موارد نیازمند بررسی</h3>
                          <p>
                            این موارد به دلیل نقص آنالیز یا اطلاعات واحد
                            در محاسبه نیاز وارد نشده‌اند.
                          </p>
                        </div>
                      </div>

                      <div className="warehouse-table-wrapper">
                        <table className="warehouse-table">
                          <thead>
                            <tr>
                              <th>ردیف</th>
                              <th>کد ماده</th>
                              <th>نام ماده اولیه</th>
                              <th>علت بررسی</th>
                            </tr>
                          </thead>
                          <tbody>
                            {incompleteAnalysis.map((item, index) => (
                              <tr
                                key={`${item.ingredient_id ?? 'item'}-${index}`}
                              >
                                <td>{index + 1}</td>
                                <td>{item.ingredient_code || '—'}</td>
                                <td>{item.ingredient_name || '—'}</td>
                                <td>
                                  {String(
                                    item.reason ??
                                    item.message ??
                                    'اطلاعات نیازمند بررسی است.'
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
{activeSection === 'purchases' && (
  <div className="warehouse-panel">
    <div className="warehouse-panel-heading">
      <div>
        <h3>درخواست‌های خرید</h3>
        <p>
          مدیریت کسری مواد اولیه، اصلاح مقادیر پیشنهادی و ارسال درخواست
          برای تأیید مدیر پروژه
        </p>
      </div>
    </div>

    <div className="warehouse-empty">
      <span className="warehouse-empty-icon">🛒</span>
      <strong>هنوز درخواستی ثبت نشده است</strong>
      <p>
        پس از انتقال اقلام دارای کسری از بخش پیش‌بینی نیاز مواد اولیه،
        درخواست خرید در این قسمت نمایش داده می‌شود.
      </p>
    </div>
  </div>
)}
          {activeSection !== 'dashboard' &&
            activeSection !== 'inventory' &&
            activeSection !== 'reorder' &&
            activeSection !== 'forecast' && 
            activeSection !== 'purchases' && (
              <div className="warehouse-panel">
                <div className="warehouse-empty">
                  <span className="warehouse-empty-icon">◷</span>
                  <strong>{activeTitle}</strong>
                  <p>
                    ساختار این بخش در حال آماده‌سازی است. اطلاعات این قسمت
                    تا زمان اتصال API مربوطه به‌صورت واقعی نمایش داده نمی‌شود.
                  </p>
                </div>
              </div>
            )}
        </main>
      </section>
    </div>
  );
}

export default Warehouse;

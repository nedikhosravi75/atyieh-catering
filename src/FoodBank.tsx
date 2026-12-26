
import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import * as XLSX from 'xlsx';
import { apiFetch } from './auth';
import './FoodBank.css';

const FOOD_PROJECT_IDS = ['1', '2'];

type Project = {
  id: string;
  project_name: string;
};

type Category = {
  id: string;
  category_name: string;
};

type Subcategory = {
  id: string;
  category_id: string;
  subcategory_name: string;
};

type Food = {
  id: string;
  project_id: string;
  code: string;
  name: string;
  group: string;
  subgroup: string;
  categoryId: string;
  subcategoryId: string;
  active: boolean;
};

type FoodForm = {
  code: string;
  name: string;
  categoryId: string;
  subcategoryId: string;
};

type ApiProject = {
  id: number | string;
  project_name: string;
};

type ApiFood = {
  id: number | string;
  project_id: number | string;
  food_code: string;
  food_name: string;
  category_name?: string | null;
  subcategory_name?: string | null;
  category_id: number | string | null;
  subcategory_id: number | string | null;
  is_active: boolean;
};

type ApiCategory = {
  id: number | string;
  category_name: string;
};

const normalize = (value: unknown) =>
  String(value ?? '').trim().replace(/\s+/g, ' ');

async function apiRequest(
  path: string,
  options: RequestInit = {}
): Promise<any> {
  const headers = new Headers(options.headers);

  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await apiFetch(path, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      data.message ||
        (response.status === 401
          ? 'نشست کاربری معتبر نیست. لطفاً خارج شوید و دوباره وارد سامانه شوید.'
          : `خطا در ارتباط با سرور (${response.status})`)
    );
  }

  return data;
}

function FoodBank() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProject, setSelectedProject] = useState('1');

  const [foods, setFoods] = useState<Food[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [subcategories, setSubcategories] = useState<Subcategory[]>([]);

  const [projectsLoading, setProjectsLoading] = useState(true);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState('همه گروه‌ها');
  const [subgroupFilter, setSubgroupFilter] = useState('همه زیرگروه‌ها');
  const [statusFilter, setStatusFilter] = useState('فعال');

  const [showForm, setShowForm] = useState(false);
  const [editingFood, setEditingFood] = useState<Food | null>(null);

  const [form, setForm] = useState<FoodForm>({
    code: '',
    name: '',
    categoryId: '',
    subcategoryId: '',
  });

  const [message, setMessage] = useState('');
  const [messageError, setMessageError] = useState(false);

  const fileRef = useRef<HTMLInputElement>(null);

  const selectedProjectName =
    projects.find((project) => project.id === selectedProject)
      ?.project_name || '';

  function showMessage(text: string, isError = false) {
    setMessage(text);
    setMessageError(isError);
  }

  // دریافت پروژه‌های مجاز
  useEffect(() => {
    let cancelled = false;

    async function loadProjects() {
      setProjectsLoading(true);

      try {
        const data = await apiRequest('/api/projects');

        const allProjects: Project[] = (
          Array.isArray(data.projects) ? data.projects : []
        ).map((project: ApiProject) => ({
          id: String(project.id),
          project_name: normalize(project.project_name),
        }));

        const foodProjects = allProjects.filter((project) =>
          FOOD_PROJECT_IDS.includes(project.id)
        );

        if (cancelled) return;

        setProjects(foodProjects);

        if (foodProjects.length > 0) {
          setSelectedProject((current) =>
            foodProjects.some((project) => project.id === current)
              ? current
              : foodProjects[0].id
          );
        } else {
          setSelectedProject('');
          setFoods([]);
          setCategories([]);
          showMessage('هیچ‌یک از پروژه‌های مجاز در سرور پیدا نشد.', true);
        }
      } catch (error) {
        if (cancelled) return;

        setProjects([]);
        setSelectedProject('');
        setFoods([]);
        setCategories([]);

        showMessage(
          error instanceof Error
            ? error.message
            : 'دریافت فهرست پروژه‌ها ناموفق بود.',
          true
        );
      } finally {
        if (!cancelled) setProjectsLoading(false);
      }
    }

    loadProjects();

    return () => {
      cancelled = true;
    };
  }, []);

  // دریافت غذاها و گروه‌های پروژه انتخاب‌شده
  async function loadProjectData(projectId: string) {
    if (!projectId) {
      setFoods([]);
      setCategories([]);
      setSubcategories([]);
      return;
    }

    setLoading(true);
    setFoods([]);
    setCategories([]);
    setSubcategories([]);

    try {
      const [foodData, categoryData] = await Promise.all([
        apiRequest(`/api/projects/${projectId}/foods`),
        apiRequest(`/api/projects/${projectId}/food-categories`),
      ]);

      setFoods(
        (Array.isArray(foodData.foods) ? foodData.foods : []).map(
          (item: ApiFood): Food => ({
            id: String(item.id),
            project_id: String(item.project_id),
            code: normalize(item.food_code),
            name: normalize(item.food_name),
            group: normalize(item.category_name),
            subgroup: normalize(item.subcategory_name),
            categoryId: String(item.category_id ?? ''),
            subcategoryId: String(item.subcategory_id ?? ''),
            active: item.is_active === true,
          })
        )
      );

      setCategories(
        (Array.isArray(categoryData.categories)
          ? categoryData.categories
          : []
        ).map((item: ApiCategory) => ({
          id: String(item.id),
          category_name: normalize(item.category_name),
        }))
      );
    } catch (error) {
      setFoods([]);
      setCategories([]);
      setSubcategories([]);

      showMessage(
        error instanceof Error
          ? error.message
          : 'دریافت اطلاعات پروژه ناموفق بود.',
        true
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (selectedProject) {
      loadProjectData(selectedProject);
    }
  }, [selectedProject]);

  // دریافت زیرگروه‌های یک گروه
  async function loadSubcategories(categoryId: string) {
    if (!categoryId) {
      setSubcategories([]);
      return;
    }

    try {
      const data = await apiRequest(
        `/api/categories/${categoryId}/subcategories`
      );

      setSubcategories(
        (Array.isArray(data.subcategories) ? data.subcategories : []).map(
          (item: any) => ({
            id: String(item.id),
            category_id: String(item.category_id),
            subcategory_name: normalize(item.subcategory_name),
          })
        )
      );
    } catch (error) {
      setSubcategories([]);

      showMessage(
        error instanceof Error
          ? error.message
          : 'دریافت زیرگروه‌ها ناموفق بود.',
        true
      );
    }
  }

  const groups = useMemo(() => categories, [categories]);

  const filteredSubcategories = useMemo(
    () =>
      subcategories.filter(
        (item) => item.category_id === form.categoryId
      ),
    [subcategories, form.categoryId]
  );

  const filterSubcategories = useMemo(() => {
    const relevantFoods = foods.filter(
      (food) =>
        groupFilter === 'همه گروه‌ها' || food.group === groupFilter
    );

    return [...new Set(relevantFoods.map((food) => food.subgroup))]
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b, 'fa'));
  }, [foods, groupFilter]);

  const activeCount = foods.filter((food) => food.active).length;

  const filteredFoods = useMemo(() => {
    const searchValue = search.trim().toLowerCase();

    return foods.filter((food) => {
      const matchesSearch =
        food.code.toLowerCase().includes(searchValue) ||
        food.name.toLowerCase().includes(searchValue);

      const matchesGroup =
        groupFilter === 'همه گروه‌ها' || food.group === groupFilter;

      const matchesSubgroup =
        subgroupFilter === 'همه زیرگروه‌ها' ||
        food.subgroup === subgroupFilter;

      const matchesStatus =
        statusFilter === 'همه' ||
        (statusFilter === 'فعال' && food.active) ||
        (statusFilter === 'غیرفعال' && !food.active);

      return (
        matchesSearch &&
        matchesGroup &&
        matchesSubgroup &&
        matchesStatus
      );
    });
  }, [foods, search, groupFilter, subgroupFilter, statusFilter]);

  function handleProjectChange(projectId: string) {
    setSelectedProject(projectId);
    setSearch('');
    setGroupFilter('همه گروه‌ها');
    setSubgroupFilter('همه زیرگروه‌ها');
    setStatusFilter('فعال');
    setShowForm(false);
    setEditingFood(null);
    setSubcategories([]);
    setMessage('');
  }

  function resetFilters() {
    setSearch('');
    setGroupFilter('همه گروه‌ها');
    setSubgroupFilter('همه زیرگروه‌ها');
    setStatusFilter('فعال');
  }

  function handleGroupFilter(value: string) {
    setGroupFilter(value);
    setSubgroupFilter('همه زیرگروه‌ها');
  }

  function openNewForm() {
    setEditingFood(null);
    setForm({
      code: '',
      name: '',
      categoryId: '',
      subcategoryId: '',
    });
    setSubcategories([]);
    setMessage('');
    setShowForm(true);
  }

  async function openEditForm(food: Food) {
    setEditingFood(food);

    setForm({
      code: food.code,
      name: food.name,
      categoryId: food.categoryId,
      subcategoryId: food.subcategoryId,
    });

    setMessage('');
    setShowForm(true);

    await loadSubcategories(food.categoryId);
  }

  async function handleCategoryChange(categoryId: string) {
    setForm((previous) => ({
      ...previous,
      categoryId,
      subcategoryId: '',
    }));

    await loadSubcategories(categoryId);
  }

  // ثبت یا ویرایش غذا
  async function saveFood(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    const code = normalize(form.code);
    const name = normalize(form.name);

    if (!code || !name || !form.categoryId || !form.subcategoryId) {
      showMessage(
        'کد، نام، گروه اصلی و زیرگروه غذا الزامی است.',
        true
      );
      return;
    }

    const duplicate = foods.some(
      (food) =>
        food.code === code &&
        food.id !== editingFood?.id
    );

    if (duplicate) {
      showMessage(
        'این کد غذا در بانک همین پروژه قبلاً ثبت شده است.',
        true
      );
      return;
    }

    setSaving(true);

    try {
      const payload = {
        food_code: code,
        food_name: name,
        description: null,
        category_id: Number(form.categoryId),
        subcategory_id: Number(form.subcategoryId),
      };

      if (editingFood) {
        await apiRequest(
          `/api/projects/${selectedProject}/foods/${editingFood.id}`,
          {
            method: 'PUT',
            body: JSON.stringify(payload),
          }
        );

        showMessage('اطلاعات غذا با موفقیت ویرایش شد.');
      } else {
        await apiRequest(
          `/api/projects/${selectedProject}/foods`,
          {
            method: 'POST',
            body: JSON.stringify(payload),
          }
        );

        showMessage('غذای جدید با موفقیت ثبت شد.');
      }

      setShowForm(false);
      setEditingFood(null);
      await loadProjectData(selectedProject);
    } catch (error) {
      showMessage(
        error instanceof Error
          ? error.message
          : 'ذخیره اطلاعات ناموفق بود.',
        true
      );
    } finally {
      setSaving(false);
    }
  }

  // تغییر وضعیت غذا
  async function toggleFood(food: Food) {
    const action = food.active ? 'غیرفعال' : 'فعال';

    const confirmed = window.confirm(
      `غذا «${food.name}» در پروژه «${selectedProjectName}» ${action} شود؟`
    );

    if (!confirmed) return;

    try {
      await apiRequest(
        `/api/projects/${selectedProject}/foods/${food.id}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            is_active: !food.active,
          }),
        }
      );

      showMessage(`وضعیت غذای ${food.name} تغییر کرد.`);
      await loadProjectData(selectedProject);
    } catch (error) {
      showMessage(
        error instanceof Error
          ? error.message
          : 'تغییر وضعیت ناموفق بود.',
        true
      );
    }
  }

  function findValue(
    row: Record<string, unknown>,
    possibleNames: string[]
  ) {
    const normalizedNames = possibleNames.map(normalize);

    const key = Object.keys(row).find((item) =>
      normalizedNames.includes(normalize(item))
    );

    return key ? normalize(row[key]) : '';
  }

  // ورود گروهی Excel به دیتابیس
  async function importExcel(file?: File) {
    if (!file) return;

    try {
      const buffer = await file.arrayBuffer();

      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheetName = workbook.SheetNames[0];
      const sheet = workbook.Sheets[firstSheetName];

      if (!sheet) {
        showMessage('فایل Excel فاقد برگه اطلاعات است.', true);
        return;
      }

      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
        sheet,
        { defval: '' }
      );

      const imported: {
        code: string;
        name: string;
        group: string;
        subgroup: string;
      }[] = [];

      const seen = new Set<string>();
      const errors: string[] = [];

      rows.forEach((row, index) => {
        const code = findValue(row, ['کد غذا', 'کد']);
        const name = findValue(row, ['نام غذا', 'نام']);
        const group = findValue(row, ['گروه اصلی', 'گروه']);
        const subgroup = findValue(row, ['زیرگروه', 'زیر گروه']);

        if (!code && !name && !group && !subgroup) return;

        if (!code || !name || !group || !subgroup) {
          errors.push(
            `ردیف ${index + 2}: کد، نام، گروه و زیرگروه الزامی است.`
          );
          return;
        }

        if (seen.has(code)) {
          errors.push(`ردیف ${index + 2}: کد ${code} تکراری است.`);
          return;
        }

        const category = categories.find(
          (item) => item.category_name === group
        );

        if (!category) {
          errors.push(
            `ردیف ${index + 2}: گروه «${group}» در دیتابیس وجود ندارد.`
          );
          return;
        }

        seen.add(code);
        imported.push({ code, name, group, subgroup });
      });

      if (imported.length === 0) {
        showMessage(
          errors.length
            ? errors.slice(0, 8).join('\n')
            : 'اطلاعات قابل ورود در فایل پیدا نشد.',
          true
        );
        return;
      }

      const existingCodes = new Set(foods.map((food) => food.code));

      const newCount = imported.filter(
        (food) => !existingCodes.has(food.code)
      ).length;

      const updateCount = imported.length - newCount;

      const summary =
        `پروژه: ${selectedProjectName}\n\n` +
        `تعداد ردیف‌های معتبر: ${imported.length}\n` +
        `غذاهای جدید: ${newCount}\n` +
        `غذاهای دارای کد قبلی: ${updateCount}\n` +
        `ردیف‌های دارای خطا: ${errors.length}\n\n` +
        'اطلاعات معتبر در دیتابیس ثبت یا به‌روزرسانی می‌شوند.\n' +
        'وضعیت غذاهای قبلی حفظ می‌شود.\n\n' +
        'آیا ادامه می‌دهید؟';

      if (!window.confirm(summary)) return;

      setSaving(true);

      const result = await apiRequest(
        `/api/projects/${selectedProject}/foods/bulk`,
        {
          method: 'POST',
          body: JSON.stringify({ foods: imported }),
        }
      );

      await loadProjectData(selectedProject);

      showMessage(
        `ورود اطلاعات با موفقیت انجام شد.\n` +
          `${result.inserted} غذای جدید ثبت شد.\n` +
          `${result.updated} غذا به‌روزرسانی شد.\n` +
          `${errors.length} ردیف دارای خطا بود.` +
          (errors.length
            ? `\n\nجزئیات خطاها:\n${errors.slice(0, 5).join('\n')}`
            : '')
      );
    } catch (error) {
      showMessage(
        error instanceof Error
          ? error.message
          : 'ورود فایل ناموفق بود.',
        true
      );
    } finally {
      setSaving(false);

      if (fileRef.current) {
        fileRef.current.value = '';
      }
    }
  }

  // خروجی Excel با تنظیم راست‌چین
  function exportExcel() {
    const rows = foods.map((food) => ({
      'کد غذا': food.code,
      'نام غذا': food.name,
      'گروه اصلی': food.group,
      زیرگروه: food.subgroup,
      وضعیت: food.active ? 'فعال' : 'غیرفعال',
    }));

    const worksheet = XLSX.utils.json_to_sheet(rows);

    worksheet['!views'] = [
      {
        rightToLeft: true,
      },
    ];

    worksheet['!cols'] = [
      { wch: 16 },
      { wch: 30 },
      { wch: 22 },
      { wch: 22 },
      { wch: 14 },
    ];

    const workbook = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(
      workbook,
      worksheet,
      'بانک غذاها'
    );

    XLSX.writeFile(
      workbook,
      `بانک_غذاها_${selectedProjectName || selectedProject}.xlsx`
    );
  }

  return (
    <div className="food-bank" dir="rtl">
      <div className="food-page-heading">
        <div>
          <span className="food-eyebrow">
            اطلاعات پایه / مدیریت اطلاعات
          </span>

          <h1>بانک غذاها</h1>

          <p>
            مدیریت کدها، مشخصات و طبقه‌بندی غذاها به تفکیک پروژه
          </p>
        </div>

        <button
          className="food-primary-btn"
          onClick={openNewForm}
          disabled={
            loading ||
            saving ||
            projectsLoading ||
            !selectedProject
          }
        >
          + افزودن غذای جدید
        </button>
      </div>

      <div
        className="food-table-panel"
        style={{ padding: 18, marginBottom: 20 }}
      >
        <label
          style={{
            display: 'block',
            marginBottom: 9,
            fontWeight: 700,
          }}
        >
          پروژه موردنظر
        </label>

        <select
          value={selectedProject}
          onChange={(e) => handleProjectChange(e.target.value)}
          disabled={projectsLoading || projects.length === 0}
          style={{
            width: '100%',
            maxWidth: 430,
            padding: 12,
            border: '1px solid #ddd',
            borderRadius: 8,
            fontFamily: 'inherit',
          }}
        >
          {projects.length === 0 && (
            <option value="">
              {projectsLoading
                ? 'در حال دریافت پروژه‌ها...'
                : 'پروژه‌ای یافت نشد'}
            </option>
          )}

          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.project_name}
            </option>
          ))}
        </select>

        <p style={{ margin: '10px 0 0', color: '#777', fontSize: 12 }}>
          اطلاعات این صفحه مستقیماً از پایگاه داده دریافت می‌شود.
        </p>
      </div>

      <div className="food-stats">
        <div className="food-stat">
          <span>کل غذاهای ثبت‌شده</span>
          <strong>{foods.length.toLocaleString('fa-IR')}</strong>
        </div>

        <div className="food-stat">
          <span>غذاهای فعال</span>
          <strong>{activeCount.toLocaleString('fa-IR')}</strong>
        </div>

        <div className="food-stat">
          <span>گروه‌های غذایی</span>
          <strong>
            {new Set(foods.map((food) => food.group)).size.toLocaleString(
              'fa-IR'
            )}
          </strong>
        </div>
      </div>

      <div className="food-import-panel">
        <div className="food-import-icon">⇧</div>

        <div className="food-import-text">
          <strong>ورود و به‌روزرسانی اطلاعات از Excel</strong>
          <span>
            اطلاعات فایل مستقیماً در بانک غذای پروژه انتخاب‌شده ثبت می‌شود.
          </span>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept=".xlsx,.xls"
          hidden
          onChange={(e) => importExcel(e.target.files?.[0])}
        />

        <button
          className="food-secondary-btn"
          onClick={() => fileRef.current?.click()}
          disabled={saving || loading || !selectedProject}
        >
          انتخاب فایل Excel
        </button>

        <button
          className="food-export-btn"
          onClick={exportExcel}
          disabled={loading || foods.length === 0}
        >
          خروجی Excel
        </button>
      </div>

      {message && (
        <div
          className="food-message"
          style={
            messageError
              ? { borderColor: '#dc7777', color: '#a52a2a' }
              : undefined
          }
        >
          <span style={{ whiteSpace: 'pre-line' }}>{message}</span>

          <button
            onClick={() => setMessage('')}
            aria-label="بستن پیام"
          >
            ×
          </button>
        </div>
      )}

      {loading && (
        <div className="food-message">
          در حال دریافت اطلاعات از پایگاه داده...
        </div>
      )}

      {showForm && (
        <form className="food-form" onSubmit={saveFood}>
          <div className="food-form-heading">
            <strong>
              {editingFood ? 'ویرایش اطلاعات غذا' : 'ثبت غذای جدید'}
            </strong>

            <button
              type="button"
              onClick={() => setShowForm(false)}
            >
              ×
            </button>
          </div>

          <div className="food-form-grid">
            <label>
              کد غذا
              <input
                value={form.code}
                onChange={(e) =>
                  setForm({ ...form, code: e.target.value })
                }
                disabled={!!editingFood || saving}
                required
              />
            </label>

            <label>
              نام غذا
              <input
                value={form.name}
                onChange={(e) =>
                  setForm({ ...form, name: e.target.value })
                }
                disabled={saving}
                required
              />
            </label>

            <label>
              گروه اصلی
              <select
                value={form.categoryId}
                onChange={(e) =>
                  handleCategoryChange(e.target.value)
                }
                disabled={saving}
                required
              >
                <option value="">انتخاب گروه اصلی</option>

                {groups.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.category_name}
                  </option>
                ))}
              </select>
            </label>

            <label>
              زیرگروه
              <select
                value={form.subcategoryId}
                onChange={(e) =>
                  setForm({
                    ...form,
                    subcategoryId: e.target.value,
                  })
                }
                disabled={!form.categoryId || saving}
                required
              >
                <option value="">انتخاب زیرگروه</option>

                {filteredSubcategories.map((subcategory) => (
                  <option key={subcategory.id} value={subcategory.id}>
                    {subcategory.subcategory_name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="food-form-actions">
            <button
              type="button"
              className="food-cancel-btn"
              onClick={() => setShowForm(false)}
              disabled={saving}
            >
              انصراف
            </button>

            <button
              type="submit"
              className="food-primary-btn"
              disabled={saving}
            >
              {saving ? 'در حال ذخیره...' : 'ذخیره اطلاعات'}
            </button>
          </div>
        </form>
      )}

      <div className="food-table-panel">
        <div className="food-table-heading">
          <div>
            <h2>فهرست غذاها</h2>
            <p>
              بانک غذای اختصاصی پروژه {selectedProjectName}
            </p>
          </div>

          <span>
            {filteredFoods.length.toLocaleString('fa-IR')} مورد
          </span>
        </div>

        <div className="food-filters">
          <input
            placeholder="جستجو بر اساس کد یا نام غذا..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />

          <select
            value={groupFilter}
            onChange={(e) => handleGroupFilter(e.target.value)}
          >
            <option value="همه گروه‌ها">همه گروه‌ها</option>

            {groups.map((category) => (
              <option
                key={category.id}
                value={category.category_name}
              >
                {category.category_name}
              </option>
            ))}
          </select>

          <select
            value={subgroupFilter}
            onChange={(e) => setSubgroupFilter(e.target.value)}
          >
            <option value="همه زیرگروه‌ها">همه زیرگروه‌ها</option>

            {filterSubcategories.map((subgroup) => (
              <option key={subgroup} value={subgroup}>
                {subgroup}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="فعال">فعال</option>
            <option value="غیرفعال">غیرفعال</option>
            <option value="همه">همه وضعیت‌ها</option>
          </select>

          <button
            type="button"
            className="food-cancel-btn"
            onClick={resetFilters}
          >
            پاک کردن فیلترها
          </button>
        </div>

        <div className="food-table-scroll">
          <table className="food-table">
            <thead>
              <tr>
                <th>ردیف</th>
                <th>کد غذا</th>
                <th>نام غذا</th>
                <th>گروه اصلی</th>
                <th>زیرگروه</th>
                <th>وضعیت</th>
                <th>عملیات</th>
              </tr>
            </thead>

            <tbody>
              {filteredFoods.map((food, index) => (
                <tr key={food.id}>
                  <td>{(index + 1).toLocaleString('fa-IR')}</td>
                  <td>{food.code}</td>
                  <td className="food-name-cell">{food.name}</td>
                  <td>{food.group}</td>
                  <td>{food.subgroup || '—'}</td>

                  <td>
                    <span
                      className={
                        food.active ? 'food-active' : 'food-inactive'
                      }
                    >
                      {food.active ? 'فعال' : 'غیرفعال'}
                    </span>
                  </td>

                  <td>
                    <div className="food-row-actions">
                      <button
                        type="button"
                        onClick={() => openEditForm(food)}
                        disabled={saving}
                      >
                        ویرایش
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleFood(food)}
                        disabled={saving}
                      >
                        {food.active
                          ? 'غیرفعال‌سازی'
                          : 'فعال‌سازی'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}

              {!loading && !projectsLoading && filteredFoods.length === 0 && (
                <tr>
                  <td colSpan={7} className="food-empty">
                    {projects.length === 0
                      ? 'ابتدا باید فهرست پروژه‌ها با موفقیت دریافت شود.'
                      : foods.length === 0
                        ? 'برای این پروژه هنوز غذایی ثبت نشده است.'
                        : 'غذایی با فیلترهای انتخاب‌شده پیدا نشد.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export default FoodBank;

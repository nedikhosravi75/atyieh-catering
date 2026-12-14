export type AllowedProject = {
  id: number;
  name: string;
  centerIds: number[];
};

export const ALLOWED_PROJECTS: AllowedProject[] = [
  {
    id: 1,
    name: 'ورق خودرو چهارمحال',
    centerIds: [1, 2],
  },
  {
    id: 2,
    name: 'فولاد سفیددشت چهارمحال و بختیاری',
    centerIds: [3],
  },
];

export const ALLOWED_PROJECT_IDS = ALLOWED_PROJECTS.map(
  (project) => project.id,
);

export function isAllowedProjectId(id: unknown): boolean {
  return ALLOWED_PROJECT_IDS.includes(Number(id));
}

export function getAllowedProject(id: unknown) {
  return ALLOWED_PROJECTS.find(
    (project) => project.id === Number(id),
  );
}

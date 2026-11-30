// Where a project's own pages are, for the employee's "My projects". The id is a database id (or, before the project list exists in
// the database, the project's name), so it is encoded.
export const MY_PROJECTS_PATH = "/timesheet/projects";
export const projectHref = (p: { id: string }) => `${MY_PROJECTS_PATH}/${encodeURIComponent(p.id)}`;

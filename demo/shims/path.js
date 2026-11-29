// Node's path for a page: POSIX's, for the paths a source in memory has.
export const basename = (path) => path.slice(path.lastIndexOf('/') + 1);
export const dirname = (path) => path.slice(0, Math.max(path.lastIndexOf('/'), 0)) || '/';
export const join = (...parts) => parts.join('/').replace(/\/+/g, '/');
export const resolve = (...parts) => join('/', ...parts);

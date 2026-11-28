// The app root: one VLESS proxy service with a public URL.
// The UUID platform secret holds the VLESS connection password.
import { appRoot } from '@prisma/composer';
import { publicUrl, variable } from '@prisma/composer-prisma-cloud';
import service from './service.mjs';

export default appRoot('classy-green-goat', ({ provision }) => {
  const uuid = provision(variable.secret({ name: 'UUID' })); // Authenticates VLESS connections.
  const web = provision(service, { input: { uuid } });
  provision(publicUrl({ id: 'site', url: publicUrl.prismaBuild(), target: web.http }));
});

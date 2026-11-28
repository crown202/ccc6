// The VLESS service: one raw-HTTP port that answers the VLESS-over-WebSocket
// inbound on /vless, exactly like the sing-box inbound in config.json did.
// Its build output is the plain-JS tree in dist/, copied from the repository
// root by the build script; packages stay external and are staged at deploy.
import { compute } from '@prisma/composer-prisma-cloud';
import { rawHttpContract } from '@prisma/composer/http';
import nodeBuild from '@prisma/composer/node';
import { type } from 'arktype';
import { secretString } from '@prisma/composer/arktype';

export default compute({
  name: 'web',
  deps: {},
  input: type({
    uuid: secretString(),
  }),
  build: nodeBuild({
    module: import.meta.url,
    dir: './dist',
    entry: './server.mjs',
    dependencies: 'external',
  }),
  expose: { http: rawHttpContract },
});

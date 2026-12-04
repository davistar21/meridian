import { TEST_DATABASE_URL } from "./env";

// Route handlers read config through env(); point them at the test services.
process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.BLOB_CONNECTION_STRING ??= "UseDevelopmentStorage=true";
process.env.AUTH_DEV_LOGIN = "true";
process.env.LOG_LEVEL = "silent";
process.env.ISSUER_KEY_ENC_KEY ??= "dGVzdC1vbmx5LXZhdWx0LWtleS0zMi1ieXRlcyEhISE";

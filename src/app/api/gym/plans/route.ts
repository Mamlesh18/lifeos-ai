import { docRoutes } from "@/lib/docStore";

const routes = docRoutes("gym_plans", /^[a-z0-9]{1,32}$/);

export const GET = routes.GET;
export const PUT = routes.PUT;

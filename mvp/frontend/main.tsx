import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router";
import { router } from "./app/router";
import "./studio.css";

createRoot(document.getElementById("root")!).render(<RouterProvider router={router} />);

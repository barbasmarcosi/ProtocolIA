import React from "react";
import {createRoot} from "react-dom/client";
import {flushSync} from "react-dom";
import PublicationApp from "./PublicationApp.jsx";
import publication from "./publication-plan.json";
// The same reviewed public presentation plan is emitted into the client bundle.
// Mount before load completes so initial session/debug state is available on reload.
const root=createRoot(document.getElementById("root"));
flushSync(()=>root.render(<PublicationApp plan={publication}/>));

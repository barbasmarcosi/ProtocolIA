import React from "react";
import {createRoot} from "react-dom/client";
import PublicationApp from "./PublicationApp.jsx";
const root=createRoot(document.getElementById("root"));
fetch("/protocolia-ui.json",{cache:"no-store"}).then(async r=>{if(!r.ok)throw Error("Manifest unavailable");const m=await r.json();if(!m.publication)throw Error("Publication not declared");root.render(<PublicationApp plan={m.publication}/>);}).catch(e=>root.render(<main role="alert">Unable to load application: {e.message}</main>));

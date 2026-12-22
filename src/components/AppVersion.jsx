import { useEffect, useState } from "react";
import { systemApi } from "../api/client";

const label = ({ version, commit }) => `v${version} (${commit})`;

/** Which build of the app and of the API is running. */
export default function AppVersion() {
  const [api, setApi] = useState(null);

  useEffect(() => {
    let active = true;
    systemApi
      .version()
      .then((res) => active && setApi(res.data))
      // Only informational: an API that is asleep or older just shows nothing.
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="app-version">
      <div title={`Built ${import.meta.env.APP_BUILT_AT}`}>
        App {label({ version: import.meta.env.APP_VERSION, commit: import.meta.env.APP_COMMIT })}
      </div>
      {api?.version && <div>API {label(api)}</div>}
    </div>
  );
}

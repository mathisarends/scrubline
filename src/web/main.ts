import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "./App";
import "./tooltip";
import { queryClient } from "./queries";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/shell.css";
import "./styles/runs.css";
import "./styles/run.css";
import "./styles/settings.css";

queryClient.mount();

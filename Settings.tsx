import { FileSelectionType, openFilePicker } from "@decky/api";
import { ConfirmModal, DropdownItem, Focusable, ModalRoot, Navigation, PanelSection, PanelSectionRow, showModal, TextField } from "@decky/ui";
import { useEffect, useState } from "react";
import ProviderBar from "./ProviderBar";
import MessageSettings from "./MessageSettings";
import { moveTabBy, positionInfo } from "./sidebarPosition";
import { buttonColor, buttonCorner, buttonOn, COLORS, CORNERS, setButtonColor, setButtonCorner, setButtonOn } from "./otimizar";
import { setSidebar, sidebarOn, sidebarSupported } from "./sidebar";
import { importKey, moveProvider, setEnabled, setKey, setAutoswitch, setHistory, setModel, setSearch, setStyle, testKey } from "./api";
import { lang, t } from "./i18n";
import { GButton, Skin } from "./ui";
import { modelLabel } from "./models";
import type { ModelInfo, ProviderInfo } from "./types";
import { changeLang, changeProvider, loadChat, notify as toast, useChat } from "./useChat";

const FALLBACK: ModelInfo[] = [{ id: "gemini-3.8-flash", group: "best" }];
/** Testa a conexão e avisa o resultado; devolve o código para o status na tela. */
const check = async () => {
  toast("testing");
  const code = await testKey().catch(() => "ERR");
  toast(code || "connected");
  return code;
};

const MASK = "********";

function KeyModal({ closeModal, onSaved, saved, provider }: { closeModal?: () => void; onSaved: () => void; saved: boolean; provider: ProviderInfo }) {
  const [value, setValue] = useState(saved ? MASK : "");
  const save = async () => {
    if (!(await setKey(value, provider.id))) return toast("BAD_KEY");
    closeModal?.();
    onSaved();
  };
  return (
    <ModalRoot closeModal={closeModal} onCancel={closeModal}>
      <Skin>
        <div style={{ whiteSpace: "pre-line", fontSize: 12, opacity: 0.85 }}><b className="px-title">{provider.name}</b>{"\n"}{provider.help[lang()]}</div>
        <GButton onClick={() => { closeModal?.(); Navigation.NavigateToExternalWeb(provider.key_url); }}>{t("getkey")}</GButton>
        <TextField label={`${t("apikey")} · ${provider.name}`} value={value} bIsPassword focusOnMount onChange={(e) => setValue(e.target.value.replace(/^\*+/, ""))} />
        <div className="px-modal-actions">
          <GButton disabled={!value.trim() || value === MASK} onClick={() => void save()}>{t("save")}</GButton>
          <GButton onClick={() => closeModal?.()}>{t("close")}</GButton>
        </div>
      </Skin>
    </ModalRoot>
  );
}

const uninstall = (p: ProviderInfo, done: () => void) =>
  showModal(
    <ConfirmModal
      strTitle={t("aiUninstall", { name: p.name })}
      strDescription={t("aiConfirm", { name: p.name })}
      onOK={() => void changeProvider("uninstall", p.id).then(done).catch(() => toast("ERR"))}
    />,
  );

export default function Settings() {
  const { langChoice } = useChat(); // refaz o desenho ao trocar de idioma
  const [hasKey, setHasKey] = useState(false);
  const [search, setSearchOn] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [model, setModelName] = useState(FALLBACK[0].id);
  const [models, setModels] = useState<ModelInfo[]>(FALLBACK);
  const [auto, setAuto] = useState(true);
  const [style, setStyleName] = useState("normal");
  const [provider, setProviderId] = useState("google");
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [general, setGeneral] = useState(true);
  const [side, setSide] = useState(sidebarOn);
  const [optBtn, setOptBtn] = useState(buttonOn);
  const [color, setColor] = useState(buttonColor);
  const [corner, setCorner] = useState(buttonCorner);
  const [place, setPlace] = useState(positionInfo);
  useEffect(() => {
    if (!side) return;
    setPlace(positionInfo());
    const timer = setInterval(() => setPlace(positionInfo()), 1000); // o menu informa a posição ao se redesenhar
    return () => clearInterval(timer);
  }, [side]);
  const moveSide = (delta: number) => { moveTabBy(delta); setPlace(positionInfo()); };

  const load = () =>
    void loadChat().then((s) => {
      setProviderId(s.provider);
      setProviders(s.providers);
      setHasKey(s.has_key);
      setSearchOn(s.search);
      setModelName(s.model);
      if (s.models?.length) setModels(s.models);
      setAuto(s.autoswitch !== false);
      setStyleName(s.style || "normal");
    });
  useEffect(load, []);

  const test = async () => setStatus(await check());
  const saved = () => { load(); void test(); };
  const reload = () => { setStatus(null); load(); };
  const current = providers.find((p) => p.id === provider);

  const pickIni = async () => {
    let path: string;
    try {
      const file = await openFilePicker(FileSelectionType.FILE, "/home/deck/Downloads", true, false, undefined, ["ini"], false, false);
      path = file.realpath || file.path;
    } catch {
      return; // seletor fechado pelo usuário
    }
    if (!(await importKey(path))) return toast("BAD_KEY");
    saved();
  };

  const row = (label: string, onClick: () => void) => (
    <PanelSectionRow>
      <GButton onClick={onClick}>{label}</GButton>
    </PanelSectionRow>
  );

  return (
    <div className="px-settings">
    <PanelSection>
      <PanelSectionRow>
        <ProviderBar providers={providers} active={provider} general={general} onGeneral={setGeneral} onChange={reload} />
      </PanelSectionRow>
      {!hasKey && (
        <PanelSectionRow>
          <div className="px-hint">{t("keyhint")}</div>
        </PanelSectionRow>
      )}
      {general ? (
        <>
          {row(`${t("autoswitch")}: ${t(auto ? "on" : "off")}`, () => { setAuto(!auto); void setAutoswitch(!auto).then(load); })}
          {row(`${t("optButton")}: ${t(optBtn ? "on" : "off")}`, () => { setButtonOn(!optBtn); setOptBtn(!optBtn); })}
          {optBtn && (
            <>
              <PanelSectionRow>
                <DropdownItem label={t("optColor")} selectedOption={color}
                  rgOptions={Object.keys(COLORS).map((c) => ({ data: c, label: t(`c_${c}`) }))}
                  onChange={(o: any) => { setButtonColor(o.data); setColor(o.data); }} />
              </PanelSectionRow>
              <PanelSectionRow>
                <div style={{ width: "100%" }}>
                  <div className="px-label">{t("optCorner")}</div>
                  <Focusable className="px-btnrow g2">
                    {CORNERS.map((c) => <GButton key={c} label={c} on={c === corner} onClick={() => { setButtonCorner(c); setCorner(c); }}>{{ tl: "↖", tr: "↗", bl: "↙", br: "↘" }[c]}</GButton>)}
                  </Focusable>
                </div>
              </PanelSectionRow>
            </>
          )}
          {sidebarSupported() && row(`${t("sidebar")}: ${t(side ? "on" : "off")}`, () => { setSidebar(!side); setSide(!side); })}
          {sidebarSupported() && side && (
            <PanelSectionRow>
              <div style={{ width: "100%" }}>
                <div className="px-label">{t("sidePos")}: {place ? `${place.index + 1}/${place.total}` : "—"}</div>
                <Focusable className="px-btnrow g2" {...({ "flow-children": "horizontal" } as any)}>
                  <GButton label="▲" disabled={!place || place.index <= 0} onClick={() => moveSide(-1)}>▲</GButton>
                  <GButton label="▼" disabled={!place || place.index >= place.total - 1} onClick={() => moveSide(1)}>▼</GButton>
                </Focusable>
                <div className="px-hint">{t("sideHint")}</div>
              </div>
            </PanelSectionRow>
          )}
          {providers.filter((p) => p.installed).length > 1 && (
            <PanelSectionRow>
              <div style={{ width: "100%" }}>
                <div className="px-label">{t("order")}</div>
                {providers.filter((p) => p.installed).map((p, i, all) => (
                  <Focusable key={p.id} className="px-order" {...({ "flow-children": "horizontal" } as any)}>
                    <GButton on={p.enabled} onClick={() => void setEnabled(p.id, !p.enabled).then(load)}>
                      {p.enabled ? "✓ " : "✕ "}{i + 1}. {p.name}{p.has_key ? "" : ` (${t("nokey")})`}
                    </GButton>
                    <GButton label="▲" disabled={i === 0} onClick={() => void moveProvider(p.id, -1).then(load)}>▲</GButton>
                    <GButton label="▼" disabled={i === all.length - 1} onClick={() => void moveProvider(p.id, 1).then(load)}>▼</GButton>
                  </Focusable>
                ))}
              </div>
            </PanelSectionRow>
          )}
          <PanelSectionRow>
            <div style={{ width: "100%" }}>
              <div className="px-label">{t("language")}</div>
              <Focusable className="px-btnrow g2" {...({ "flow-children": "horizontal" } as any)}>
                {([["auto", t("auto")], ["pt", "Português"], ["en", "English"], ["es", "Español"]] as const).map(([v, label]) => (
                  <GButton key={v} on={langChoice === v} onClick={() => changeLang(v)}>
                    {langChoice === v ? "● " : ""}{label}
                  </GButton>
                ))}
              </Focusable>
            </div>
          </PanelSectionRow>
          <PanelSectionRow>
            <div style={{ width: "100%" }}>
              <div className="px-label">{t("style")}</div>
              <Focusable className="px-btnrow g3" {...({ "flow-children": "horizontal" } as any)}>
                {([["short", "styleShort"], ["normal", "styleNormal"], ["long", "styleLong"]] as const).map(([v, key]) => (
                  <GButton key={v} on={style === v} onClick={() => { setStyleName(v); void setStyle(v); }}>
                    {style === v ? "● " : ""}{t(key)}
                  </GButton>
                ))}
              </Focusable>
            </div>
          </PanelSectionRow>
          <PanelSectionRow>
            <MessageSettings />
          </PanelSectionRow>
        </>
      ) : (
        <>
          {current && row(`${t("apikey")} ${current.name}${hasKey ? `: ${MASK}` : ""}`, () => showModal(<KeyModal provider={current} onSaved={saved} saved={hasKey} />))}
          {row(t("key"), () => void pickIni())}
          {current?.privacy && (
            <PanelSectionRow>
              <div className="px-hint">{t("privacy")}</div>
            </PanelSectionRow>
          )}
          {row(t("test"), () => void test())}
          {status !== null && (
            <PanelSectionRow>
              <div className="px-hint">{t(status || "connected")}</div>
            </PanelSectionRow>
          )}
          {current?.search && row(`${t("search")}: ${t(search ? "on" : "off")}`, () => { setSearchOn(!search); void setSearch(!search); })}
          <PanelSectionRow>
            <DropdownItem
              key={provider}
              label={t("model")}
              layout="below"
              rgOptions={models.map((m) => ({ data: m.id, label: modelLabel(m.id, m.group) }))}
              selectedOption={model}
              onChange={(o) => { setModelName(o.data); setStatus(null); void setModel(o.data); }}
            />
          </PanelSectionRow>
          {current && (
            <PanelSectionRow>
              <div style={{ width: "100%" }}>
                <div className="px-label">{t("hist")}: {current.history_n === 0 ? t("histNone") : current.history_n}</div>
                <Focusable className="px-btnrow g2" {...({ "flow-children": "horizontal" } as any)}>
                  <GButton label="−" disabled={current.history_n <= 0} onClick={() => void setHistory(current.id, current.history_n - 1).then(load)}>−</GButton>
                  <GButton label="+" disabled={current.history_n >= 8} onClick={() => void setHistory(current.id, current.history_n + 1).then(load)}>+</GButton>
                </Focusable>
              </div>
            </PanelSectionRow>
          )}
          {current && provider !== "google" && row(t("aiUninstall", { name: current.name }), () => uninstall(current, reload))}
        </>
      )}
    </PanelSection>
    </div>
  );
}

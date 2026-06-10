const $ = id => document.getElementById(id);

const state = { paciente: {}, medicamentos: [], alarmes: [] };
const config = { som: true, voz: true, antecipar: 0, tema: false, fonte: "14px" };
const alarmeDisparado = {};
let usuarioAtual = null;

let audioCtx = null;

function getAudioCtx() {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    return audioCtx;
}

function tocarBipe() {
    try {
        const ctx = getAudioCtx();
        const beeps = [
            { freq: 880,  start: 0,   dur: 0.15 },
            { freq: 880,  start: 0.2, dur: 0.15 },
            { freq: 1100, start: 0.4, dur: 0.3  }
        ];
        beeps.forEach(b => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.connect(gain); gain.connect(ctx.destination);
            osc.type = "sine"; osc.frequency.value = b.freq;
            gain.gain.setValueAtTime(0, ctx.currentTime + b.start);
            gain.gain.linearRampToValueAtTime(0.6, ctx.currentTime + b.start + 0.01);
            gain.gain.linearRampToValueAtTime(0,   ctx.currentTime + b.start + b.dur);
            osc.start(ctx.currentTime + b.start);
            osc.stop(ctx.currentTime  + b.start + b.dur + 0.05);
        });
    } catch(e) { console.warn("Erro ao tocar som:", e); }
}

function falarMedicamento(nome) {
    if (!window.speechSynthesis) return;
    const u = new SpeechSynthesisUtterance(`Hora de tomar ${nome}`);
    u.lang = "pt-BR"; u.rate = 0.9;
    window.speechSynthesis.speak(u);
}

function listarContas() {
    const contas = localStorage.getItem("ema_contas");
    return contas ? JSON.parse(contas) : [];
}

function salvarContas(contas) {
    localStorage.setItem("ema_contas", JSON.stringify(contas));
}

function chaveUsuario(nome, nasc) {
    return "ema_user_" + nome.trim().toLowerCase().replace(/\s+/g, "_") + "_" + nasc;
}

function salvarLocalStorage() {
    if (!usuarioAtual) return;
    localStorage.setItem(usuarioAtual + "_state",  JSON.stringify(state));
    localStorage.setItem(usuarioAtual + "_config", JSON.stringify(config));
}

function carregarLocalStorage() {
    if (!usuarioAtual) return;
    const s = localStorage.getItem(usuarioAtual + "_state");
    const c = localStorage.getItem(usuarioAtual + "_config");
    if (s) Object.assign(state,  JSON.parse(s));
    if (c) Object.assign(config, JSON.parse(c));
}

function mudarAba(aba) {
    $("form-login").style.display    = aba === "login"    ? "block" : "none";
    $("form-cadastro").style.display = aba === "cadastro" ? "block" : "none";
    document.querySelectorAll(".auth-tab").forEach((t, i) => {
        t.classList.toggle("ativo",
            (aba === "login"    && i === 0) ||
            (aba === "cadastro" && i === 1)
        );
    });
}

function fazerCadastro() {
    const nome   = $("cad-nome").value.trim();
    const nasc   = $("cad-nasc").value;
    const senha  = $("cad-senha").value;
    const senha2 = $("cad-senha2").value;
    const erro   = $("cad-erro");

    if (!nome || !nasc || !senha) { erro.textContent = "Preencha todos os campos!"; return; }
    if (senha !== senha2)          { erro.textContent = "As senhas não coincidem!";   return; }
    if (senha.length < 4)          { erro.textContent = "Senha mínima de 4 caracteres!"; return; }

    const contas = listarContas();
    const chave  = chaveUsuario(nome, nasc);

    if (contas.find(c => c.chave === chave)) {
        erro.textContent = "Já existe uma conta com esse nome e data de nascimento!";
        return;
    }

    contas.push({ nome, nasc, chave, senha });
    salvarContas(contas);

    erro.style.color = "green";
    erro.textContent = "Conta criada! Faça login.";

    setTimeout(() => {
        ["cad-nome","cad-nasc","cad-senha","cad-senha2"].forEach(id => $(id).value = "");
        erro.textContent = "";
        mudarAba("login");
        renderContasSalvas();
    }, 1200);
}

function fazerLogin() {
    const nome  = $("login-nome").value.trim();
    const senha = $("login-senha").value;
    const erro  = $("login-erro");
    const lembrar = $("login-lembrar").checked;

    if (!nome || !senha) { erro.textContent = "Preencha todos os campos!"; return; }

    const contas = listarContas();
    // Busca por nome (usuário) sem exigir data de nascimento no login
    const conta = contas.find(c => c.nome.trim().toLowerCase() === nome.toLowerCase());

    if (!conta)                { erro.textContent = "Usuário não encontrado!"; return; }
    if (conta.senha !== senha) { erro.textContent = "Senha incorreta!";        return; }

    if (lembrar) {
        localStorage.setItem("ema_sessao", conta.chave);
    } else {
        localStorage.removeItem("ema_sessao");
    }

    entrarComConta(conta);
}

function entrarComConta(conta) {
    usuarioAtual = conta.chave;

    Object.assign(state,  { paciente: {}, medicamentos: [], alarmes: [] });
    Object.assign(config, { som: true, voz: true, antecipar: 0, tema: false, fonte: "14px" });

    carregarLocalStorage();

    $("menu-nome-user").textContent = conta.nome;
    $("menu-nasc-user").textContent = conta.nasc;

    // Atualiza boas-vindas com nome do usuário
    const primeiroNome = conta.nome.split(" ")[0];
    $("titulo-boas-vindas").textContent = `🏠 Bem vindo, ${primeiroNome}!`;

    $("tela-auth").style.display    = "none";
    $("tela-sistema").style.display = "flex";

    renderMeds();
    renderAlarmes();
    renderTratamentosInicio();
    atualizarProximo();

    if (state.paciente.nome) {
        ["nome","cpf","datanasc","tipo","endereco"].forEach(k => {
            const s = $("s-" + k); const i = $("i-" + k);
            if (s) s.textContent = state.paciente[k];
            if (i) i.textContent = state.paciente[k];
        });
        $("card-paciente").style.display = "block";
        $("dados-salvos").style.display  = "block";
    } else {
        $("card-paciente").style.display = "none";
        $("dados-salvos").style.display  = "none";
    }

    $("cfg-som").checked     = config.som;
    $("cfg-voz").checked     = config.voz;
    $("cfg-antecipar").value = config.antecipar;
    $("cfg-tema").checked    = config.tema;

    aplicarTema();

    mostrar("inicio");
}

function renderContasSalvas() {
    const contas = listarContas();
    const box    = $("contas-salvas-box");
    const lista  = $("lista-contas-salvas");

    if (!contas.length) { box.style.display = "none"; return; }

    box.style.display = "block";
    lista.innerHTML = contas.map(c => `
        <div class="conta-item" onclick="preencherLogin('${c.nome}')">
            <div class="conta-info">
                <p>${c.nome}</p>
                <span>${c.nasc}</span>
            </div>
            <span class="conta-seta">›</span>
        </div>
    `).join("");
}

function preencherLogin(nome) {
    $("login-nome").value = nome;
    $("login-senha").focus();
}

function confirmarSair() {
    $("modal-sair").classList.add("aberto");
}

function fecharModalSair() {
    $("modal-sair").classList.remove("aberto");
}

function executarSair() {
    fecharModalSair();
    localStorage.removeItem("ema_sessao");
    usuarioAtual = null;

    ["login-nome","login-senha"].forEach(id => $(id).value = "");
    $("login-erro").textContent = "";
    $("login-lembrar").checked = false;

    $("tela-sistema").style.display = "none";
    $("tela-auth").style.display    = "flex";

    mudarAba("login");
    renderContasSalvas();
    document.body.classList.remove("dark");
}

document.querySelectorAll(".menu a").forEach(link => {
    link.addEventListener("click", () => {
        document.querySelectorAll(".menu a").forEach(l => l.classList.remove("ativo"));
        link.classList.add("ativo");
        if (window.innerWidth <= 768) fecharMenuMobile();
    });
});

function isMobile() { return window.innerWidth <= 768; }

function ajustarConteudo() {
    if (isMobile()) return;
    const recolhido = $("menu").classList.contains("recolhido");
    document.querySelector(".conteudo").style.marginLeft = recolhido ? "0px" : "220px";
}

function recolher() {
    const menu = $("menu");
    menu.classList.toggle("recolhido");
    $("btn-abrir").classList.toggle("visivel", menu.classList.contains("recolhido"));
    ajustarConteudo();
}

function abrirMenu() {
    $("menu").classList.remove("recolhido");
    if (isMobile()) $("overlay").classList.add("visivel");
    else { $("btn-abrir").classList.remove("visivel"); ajustarConteudo(); }
}

function fecharMenuMobile() {
    $("menu").classList.add("recolhido");
    $("overlay").classList.remove("visivel");
}

function mostrar(pagina) {
    document.querySelectorAll(".pagina").forEach(p => p.classList.remove("ativa"));
    $("pagina-" + pagina).classList.add("ativa");
    if (pagina === "alarmes") atualizarSelectMeds();
}

function editar() {
    document.querySelectorAll("#pagina-dados input, #pagina-dados select")
        .forEach(c => c.disabled = false);
    $("mensagem").textContent = "";
}

function formatarCPF(input) {
    let v = input.value.replace(/\D/g, "").slice(0, 11);
    if (v.length > 9)      v = v.replace(/(\d{3})(\d{3})(\d{3})(\d{0,2})/, "$1.$2.$3-$4");
    else if (v.length > 6) v = v.replace(/(\d{3})(\d{3})(\d{0,3})/, "$1.$2.$3");
    else if (v.length > 3) v = v.replace(/(\d{3})(\d{0,3})/, "$1.$2");
    input.value = v;
}

function salvar() {
    const get  = id => $(id).value.trim();
    const msg  = $("mensagem");
    const nome = get("nome");
    const cpf  = get("cpf");
    const nasc = get("datanasc");
    const rua  = get("rua");
    const num  = get("numero");
    const bairro = get("bairro");
    const cidade = get("cidade");

    if (!nome) { msg.style.color="red"; msg.textContent="Nome é obrigatório!"; return; }
    if (/\d/.test(nome)) { msg.style.color="red"; msg.textContent="Nome não pode conter números!"; return; }

    const cpfLimpo = cpf.replace(/\D/g,"");
    if (!cpf) { msg.style.color="red"; msg.textContent="CPF é obrigatório!"; return; }
    if (cpfLimpo.length !== 11) { msg.style.color="red"; msg.textContent="CPF deve ter 11 dígitos!"; return; }

    if (nasc) {
        const ano = parseInt(nasc.split("-")[0]);
        if (ano < 1960 || ano > 2025) { msg.style.color="red"; msg.textContent="Ano de nascimento deve ser entre 1960 e 2025!"; return; }
    }

    if (rua && /\d/.test(rua))    { msg.style.color="red"; msg.textContent="Rua não pode conter números!"; return; }
    if (bairro && /\d/.test(bairro)) { msg.style.color="red"; msg.textContent="Bairro não pode conter números!"; return; }
    if (cidade && /\d/.test(cidade)) { msg.style.color="red"; msg.textContent="Cidade não pode conter números!"; return; }
    if (num && /\D/.test(num))    { msg.style.color="red"; msg.textContent="Número da casa deve conter apenas dígitos!"; return; }

    const endereco = `${rua}, ${num} - ${bairro} - ${cidade}`;
    state.paciente = { nome, cpf, datanasc: nasc, tipo: get("tipo"), endereco };

    ["nome","cpf","datanasc","tipo","endereco"].forEach(k => {
        const s = $("s-"+k), i = $("i-"+k);
        if (s) s.textContent = state.paciente[k];
        if (i) i.textContent = state.paciente[k];
    });

    document.querySelectorAll("#pagina-dados input, #pagina-dados select")
        .forEach(c => c.disabled = true);

    $("card-paciente").style.display = "block";
    $("dados-salvos").style.display  = "block";
    salvarLocalStorage();
    msg.style.color = "green"; msg.textContent = "Dados salvos com sucesso!";
}

function toggleTratamentoOutro(sel) {
    const box = $("outro-tratamento-box");
    box.style.display = sel.value === "__outro__" ? "block" : "none";
    if (sel.value !== "__outro__") $("med-tratamento-outro").value = "";
}

function adicionarMed() {
    const get = id => $(id).value.trim();
    const nome = get("med-nome"), dosagem = get("med-dosagem");
    const selTrat = $("med-tratamento").value;
    const msg  = $("med-mensagem");

    let tratamento = selTrat;
    if (selTrat === "__outro__") {
        tratamento = get("med-tratamento-outro");
        if (!tratamento) { msg.style.color="red"; msg.textContent="Descreva o tratamento!"; return; }
    }

    if (!nome || !dosagem || !selTrat) { msg.style.color="red"; msg.textContent="Preencha todos os campos!"; return; }

    state.medicamentos.push({ nome, dosagem, unidade: $("med-unidade").value, tratamento });
    salvarLocalStorage();
    ["med-nome","med-dosagem","med-tratamento-outro"].forEach(id => $(id).value = "");
    $("med-tratamento").value = "";
    $("outro-tratamento-box").style.display = "none";
    $("med-nome").focus();
    msg.style.color="green"; msg.textContent="Medicamento adicionado!";
    renderMeds(); renderTratamentosInicio();
}

function excluirMed(i) {
    if (!confirm(`Deseja remover o medicamento ${state.medicamentos[i].nome}?`)) return;
    state.medicamentos.splice(i, 1);
    salvarLocalStorage(); renderMeds(); renderTratamentosInicio();
}

function renderMeds() {
    const lista = $("lista-med");
    lista.innerHTML = !state.medicamentos.length
        ? '<p class="vazio">Nenhum medicamento cadastrado.</p>'
        : state.medicamentos.map((m,i) => `
            <div class="item-med">
                <div class="info"><p>💊 ${m.nome}</p><span>${m.dosagem} ${m.unidade} — ${m.tratamento}</span></div>
                <button class="btn-excluir" onclick="excluirMed(${i})">✕ Remover</button>
            </div>`).join("");
}

function renderTratamentosInicio() {
    const container = $("container-tratamentos");
    const lista     = $("lista-tratamentos-inicio");
    const trats     = [...new Set(state.medicamentos.map(m => m.tratamento))];
    if (trats.length) {
        container.style.display = "block";
        lista.innerHTML = trats.map(t => `<span class="tag-inicio">${t}</span>`).join("");
    } else { container.style.display = "none"; }
}

function atualizarSelectMeds() {
    const sel = $("al-med"), atual = sel.value;
    sel.innerHTML = '<option value="">Selecione...</option>' +
        state.medicamentos.map((m,i) =>
            `<option value="${i}" ${atual==i?"selected":""}>${m.nome} ${m.dosagem}${m.unidade}</option>`
        ).join("");
}

function diasSelecionados() {
    return [...document.querySelectorAll("#dias-semana input:checked")].map(c => c.value);
}

function adicionarAlarme() {
    const medIdx = $("al-med").value, hora = $("al-hora").value;
    const dias = diasSelecionados(), msg = $("al-mensagem");
    const frequencia = $("al-frequencia").value;

    if (medIdx==="") { msg.style.color="red"; msg.textContent="Selecione um medicamento!"; return; }
    if (!hora)       { msg.style.color="red"; msg.textContent="Defina um horário!"; return; }
    if (!dias.length){ msg.style.color="red"; msg.textContent="Selecione ao menos um dia!"; return; }

    const med = state.medicamentos[medIdx];
    state.alarmes.push({ id: Date.now(), med: med.nome, dose: `${med.dosagem}${med.unidade}`, hora, dias, ativo: true, tratamento: med.tratamento, frequencia });
    salvarLocalStorage();
    msg.style.color="green"; msg.textContent="Alarme adicionado!";
    $("al-hora").value = "";
    $("al-frequencia").value = "";
    renderAlarmes(); atualizarProximo();
}

function excluirAlarme(id) {
    const a = state.alarmes.find(a => a.id===id);
    if (!confirm(`Deseja excluir o alarme de ${a.med} às ${a.hora}?`)) return;
    state.alarmes = state.alarmes.filter(a => a.id!==id);
    salvarLocalStorage(); renderAlarmes(); atualizarProximo();
}

function toggleAlarme(id) {
    const a = state.alarmes.find(a => a.id===id);
    if (a) a.ativo = !a.ativo;
    salvarLocalStorage(); renderAlarmes(); atualizarProximo();
}

function freqLabel(f) {
    const map = { "1h":"A cada 1h","2h":"A cada 2h","4h":"A cada 4h","6h":"A cada 6h","8h":"A cada 8h","12h":"A cada 12h","24h":"1x ao dia" };
    return map[f] || "";
}

function renderAlarmes() {
    const lista = $("lista-alarmes");
    lista.innerHTML = !state.alarmes.length
        ? '<p class="vazio">Nenhum alarme cadastrado.</p>'
        : state.alarmes.map(a => `
            <div class="item-alarme">
                <div class="alarme-esq">
                    <div class="alarme-hora">${a.hora}</div>
                    <div class="alarme-info">
                        <p>💊 ${a.med}<span class="tag-tratamento">${a.tratamento}</span></p>
                        <span>${a.dose}${a.frequencia ? " · " + freqLabel(a.frequencia) : ""}</span>
                        <div class="alarme-dias">${a.dias.map(d=>`<span class="dia-pill">${d}</span>`).join("")}</div>
                    </div>
                </div>
                <div class="alarme-dir">
                    <label class="toggle">
                        <input type="checkbox" ${a.ativo?"checked":""} onchange="toggleAlarme(${a.id})">
                        <span class="slider"></span>
                    </label>
                    <button class="btn-excluir" onclick="excluirAlarme(${a.id})">✕</button>
                </div>
            </div>`).join("");
}

function atualizarProximo() {
    const agora = new Date();
    const hhmm  = (h,m) => h*60+m;
    const agoraMin = hhmm(agora.getHours(), agora.getMinutes());
    const diasNome = ["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"];
    const diaHoje  = diasNome[agora.getDay()];

    const candidatos = state.alarmes
        .filter(a => a.ativo && a.dias.includes(diaHoje))
        .map(a => { const [h,m] = a.hora.split(":").map(Number); return {...a, min: hhmm(h,m)}; })
        .filter(a => a.min > agoraMin)
        .sort((a,b) => a.min - b.min)
        .slice(0, 5); // mostra até 5 próximos

    const card = $("card-proximos");
    const lista = $("lista-proximos");
    if (candidatos.length) {
        lista.innerHTML = candidatos.map(a => `
            <div class="prox-item">
                <div class="prox-hora-item">${a.hora}</div>
                <div class="prox-info">
                    <p>${a.med}</p>
                    <span>${a.dose}</span>
                </div>
                ${a.frequencia ? `<span class="prox-freq">${freqLabel(a.frequencia)}</span>` : ""}
            </div>`).join("");
        card.style.display = "block";
    } else {
        card.style.display = "none";
    }
}

function verificarAlarmes() {
    if (!usuarioAtual) return;
    const agora    = new Date();
    const diasNome = ["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"];
    const diaHoje  = diasNome[agora.getDay()];
    const horaAtual = String(agora.getHours()).padStart(2,"0") + ":" + String(agora.getMinutes()).padStart(2,"0");
    const chaveMinuto = `${diaHoje}-${horaAtual}`;

    state.alarmes.forEach(a => {
        if (!a.ativo || !a.dias.includes(diaHoje)) return;
        let horaDisparo = a.hora;
        if (config.antecipar > 0) {
            const [h,m] = a.hora.split(":").map(Number);
            const total = h*60+m - config.antecipar;
            if (total >= 0) horaDisparo = String(Math.floor(total/60)).padStart(2,"0")+":"+String(total%60).padStart(2,"0");
        }
        const chaveAlarme = `${a.id}-${chaveMinuto}`;
        if (horaDisparo === horaAtual && !alarmeDisparado[chaveAlarme]) {
            alarmeDisparado[chaveAlarme] = true;
            Object.keys(alarmeDisparado).forEach(k => { if (!k.includes(chaveMinuto)) delete alarmeDisparado[k]; });
            dispararAlarme(a);
        }
    });
    atualizarProximo();
}

function dispararAlarme(alarme) {
    mostrarToast(`⏰ Hora do medicamento!`, `💊 ${alarme.med} — ${alarme.dose}`);
    if (config.som) tocarBipe();
    if (config.voz) setTimeout(() => falarMedicamento(alarme.med), 800);
}

function mostrarToast(titulo, corpo) {
    $("toast-titulo").textContent = titulo;
    $("toast-corpo").textContent  = corpo;
    $("toast").classList.add("show");
    setTimeout(() => $("toast").classList.remove("show"), 8000);
}

function fecharToast() { $("toast").classList.remove("show"); }

function salvarConfig() {
    config.som       = $("cfg-som").checked;
    config.voz       = $("cfg-voz").checked;
    config.antecipar = parseInt($("cfg-antecipar").value);
    salvarLocalStorage();
}

function aplicarTema() {
    config.tema = $("cfg-tema").checked;
    document.body.classList.toggle("dark", config.tema);
    salvarLocalStorage();
}

renderContasSalvas();

const sessaoSalva = localStorage.getItem("ema_sessao");
if (sessaoSalva) {
    const contas = listarContas();
    const conta  = contas.find(c => c.chave === sessaoSalva);
    if (conta) {
        entrarComConta(conta);
        $("login-lembrar").checked = true;
    } else {
        localStorage.removeItem("ema_sessao");
    }
}

document.addEventListener("click", () => { if (!audioCtx) getAudioCtx(); }, { once: true });

setInterval(verificarAlarmes, 10000);
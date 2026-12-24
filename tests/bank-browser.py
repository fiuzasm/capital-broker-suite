"""Exercita os componentes do CRM com transporte sintético, sem credenciais."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import tempfile
from time import perf_counter

from selenium import webdriver
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.support.ui import WebDriverWait

SIZES = [(1920, 1080), (1440, 900), (1366, 768), (768, 1024), (390, 844)]


def click(browser, label):
    locator = (By.XPATH, f"//button[normalize-space(.)='{label}']")
    element = WebDriverWait(browser, 10).until(
        lambda driver: next((el for el in driver.find_elements(*locator)
                             if el.is_displayed() and el.is_enabled()), False)
    )
    browser.execute_script("arguments[0].scrollIntoView({block:'center'})", element)
    element.click()


def wait_text(browser, value):
    WebDriverWait(browser, 10).until(
        lambda driver: value in driver.find_element(By.TAG_NAME, "body").text
    )


def select_banks(browser):
    boxes = browser.find_elements(By.CSS_SELECTOR, "fieldset input[type=checkbox]")
    for box in boxes:
        if box.is_enabled() and not box.is_selected():
            box.click()


def capture(browser, output, name):
    browser.execute_script("window.scrollTo(0, 0)")
    browser.execute_async_script("""
        const done = arguments[0];
        const finite = document.getAnimations().filter(
          (animation) => Number.isFinite(animation.effect?.getComputedTiming().endTime)
        );
        Promise.allSettled(finite.map((animation) => animation.finished)).then(done);
    """)
    assert browser.execute_script(
        "return document.documentElement.scrollWidth <= window.innerWidth + 1"
    ), f"Overflow horizontal em {name}"
    if output:
        assert browser.save_screenshot(str(output / (name + ".png")))


def flow(browser, baseline, size, output):
    suffix = f"{size[0]}x{size[1]}"
    started = perf_counter()
    wait_text(browser, "Home Equity")
    select_banks(browser)
    if baseline:
        wait_text(browser, "Responsável")
        civil = browser.find_element(By.XPATH, "//label[contains(.,'Estado civil')]/select")
        civil.find_element(By.XPATH, "option[.='Casado']").click()
        if output:
            browser.save_screenshot(str(output / ("antes-" + suffix + ".png")))
    else:
        capture(browser, output, "depois-instituicoes-" + suffix)
        click(browser, "Continuar")
        wait_text(browser, "Dados pessoais")
        for group in ["Dados pessoais", "Garantia"]:
            details = browser.find_element(By.XPATH, f"//details[summary[contains(.,'{group}')]]")
            if not details.get_property("open"):
                summary = details.find_element(By.TAG_NAME, "summary")
                browser.execute_script("arguments[0].scrollIntoView({block:'center'})", summary)
                summary.send_keys(Keys.ENTER)
        cpf = browser.find_element(By.XPATH, "//label[span[contains(.,'CPF')]]//input")
        assert cpf.get_attribute("value") == "000.000.000-00"
        cpf.send_keys(Keys.CONTROL, "a", Keys.BACKSPACE)
        assert cpf.get_attribute("value") == ""
        cpf.send_keys("00000000000")
        assert cpf.get_attribute("value") == "000.000.000-00"
        area = browser.find_element(By.XPATH, "//label[span[contains(.,'Área construída')]]//input")
        area.send_keys(Keys.CONTROL, "a", Keys.BACKSPACE, "abc")
        assert area.get_attribute("value") == ""
        area.send_keys("125,50")
        click(browser, "Continuar")
        wait_text(browser, "Inventário do Nextcloud")
        capture(browser, output, "depois-documentos-" + suffix)
        click(browser, "Voltar")
        wait_text(browser, "Dados pessoais")
        details = browser.find_element(By.XPATH, "//details[summary[contains(.,'Garantia')]]")
        if not details.get_property("open"):
            summary = details.find_element(By.TAG_NAME, "summary")
            browser.execute_script("arguments[0].scrollIntoView({block:'center'})", summary)
            summary.send_keys(Keys.ENTER)
        assert browser.find_element(By.XPATH, "//label[span[contains(.,'Área construída')]]//input").get_attribute("value") == "125,50"
        wait_text(browser, "m²")
        capture(browser, output, "depois-dados-" + suffix)
        click(browser, "Continuar")
        click(browser, "Continuar")
    elapsed_start = perf_counter()
    click(browser, "Revisar instituições")
    WebDriverWait(browser, 12).until(
        lambda driver: sum("Pronto para prévia" in card.text
                           for card in driver.find_elements(By.TAG_NAME, "article")) == 3
    )
    review_ms = round((perf_counter() - elapsed_start) * 1000)
    if not baseline:
        click(browser, "Acompanhar prévias")
    wait_text(browser, "Executar prévias (3)")
    requests = browser.execute_script("return window.bankRequests.map(({action})=>action)")
    if not baseline:
        click(browser, "Voltar")
        capture(browser, output, "depois-revisao-" + suffix)
        click(browser, "Acompanhar prévias")
        click(browser, "Executar prévias (3)")
        wait_text(browser, "Autenticando")
        buttons = browser.find_elements(By.XPATH, "//button[normalize-space(.)='Submeter proposta']")
        assert len(buttons) == 3 and all(not button.is_enabled() for button in buttons)
        assert not browser.execute_script("return window.bankRequests.some(r=>r.action==='submitProposal')")
        click(browser, "Visualizar navegador ao vivo")
        wait_text(browser, "Fechar visualização")
        WebDriverWait(browser, 10).until(
            lambda driver: driver.find_elements(By.CSS_SELECTOR, "img[alt^='Navegador da prévia']")
        )
        capture(browser, output, "depois-previas-" + suffix)
    return {
        "viewport": size,
        "review_ms": review_ms,
        "react_review_commits": browser.execute_script("return performance.getEntriesByName(\"bank-review:commit\").length"),
        "flow_ms": round((perf_counter() - started) * 1000),
        "requests": {action: requests.count(action) for action in sorted(set(requests))},
        "measures": browser.execute_script(
            "return performance.getEntriesByType('measure').filter(e=>e.name.startsWith('bank-')).map(({name,duration})=>({name,duration}))"
        ),
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path)
    parser.add_argument("--baseline", action="store_true")
    args = parser.parse_args()
    if args.output:
        args.output.mkdir(parents=True, exist_ok=True)
    opts = webdriver.ChromeOptions()
    opts.add_argument("--headless=new")
    binary = os.environ.get("FCC_CHROME")
    if binary:
        opts.binary_location = binary
    driver = os.environ.get("FCC_CHROMEDRIVER")
    with tempfile.TemporaryDirectory() as directory:
        subprocess.run(["node", "tests/bank-browser.fixture.mjs", directory], check=True)
        if args.baseline and os.environ.get("FCC_FIXTURE_CSS"):
            import shutil
            shutil.copyfile(os.environ["FCC_FIXTURE_CSS"], Path(directory) / "fixture.css")
            html = Path(directory) / "index.html"
            html.write_text(html.read_text().replace('<meta charset="utf-8">', '<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="fixture.css">'))
        with webdriver.Chrome(options=opts, service=Service(driver) if driver else None) as browser:
            page = (Path(directory) / "index.html").as_uri()
            browser.get(page + "#mfa")
            wait_text(browser, "Home Equity")
            assert "Código do autenticador" not in browser.find_element(By.TAG_NAME, "body").text
            browser.get("about:blank")
            browser.get(page + "#auto")
            wait_text(browser, "Auto Equity")
            boxes = browser.find_elements(By.CSS_SELECTOR, "fieldset input[type=checkbox]")
            assert [box.is_enabled() for box in boxes] == [True, False, False]
            if not args.baseline:
                browser.get("about:blank")
                browser.get(page + "#portfolio")
                click(browser, "Importar operações bancárias")
                click(browser, "Consultar selecionadas")
                wait_text(browser, "Autenticação pendente.")
                click(browser, "Selecionar")
                wait_text(browser, "Cliente da carteira")
                assert len(browser.find_elements(By.CSS_SELECTOR, "tbody input[type=checkbox]")) == 1
                browser.find_element(By.CSS_SELECTOR, "tbody input[type=checkbox]").click()
                click(browser, "Revisar seleção (1)")
                click(browser, "Aprovar importação")
                wait_text(browser, "1 leads criados")
                click(browser, "Selecionar")
                click(browser, "Revisar")
                assert "ID do lead confirmado" not in browser.find_element(By.TAG_NAME, "body").text
                click(browser, "Buscar lead")
                wait_text(browser, "Cliente existente sintético")
                browser.find_element(By.CSS_SELECTOR, '[name="portfolio-lead"]').click()
                reason = browser.find_element(By.XPATH, "//label[contains(.,'Como você confirmou o titular?')]/input")
                reason.send_keys("Conferência sintética na ficha")
                click(browser, "Confirmar vínculo individual")
                wait_text(browser, "1 propostas vinculadas")
                click(browser, "Selecionar")
                click(browser, "Revisar")
                click(browser, "Criar novo lead")
                browser.find_element(By.XPATH, "//label[contains(.,'CPF ou CNPJ conferido')]/input").send_keys("52998224725")
                browser.find_element(By.XPATH, "//label[contains(.,'Como você confirmou o titular?')]/input").send_keys("Documento sintético conferido")
                click(browser, "Criar lead e vincular")
                wait_text(browser, "1 leads criados")
                assert not browser.execute_script("return window.bankRequests.some(r=>r.action==='submitProposal')")
                browser.get("about:blank")
                browser.get(page + "#documents-select")
                wait_text(browser, "Associe a pasta")
                click(browser, "Pesquisar")
                wait_text(browser, "Pastas encontradas")
                browser.find_element(By.CSS_SELECTOR, "input[type=radio]").click()
                click(browser, "Confirmar associação")
                wait_text(browser, "Pasta vinculada a este lead")
                browser.get("about:blank")
                browser.get(page + "#documents-create")
                wait_text(browser, "Associe a pasta")
                click(browser, "Localizar pelo CPF ou criar pasta")
                wait_text(browser, "Pasta existente vinculada pelo CPF.")
                browser.get("about:blank")
                browser.get(page + "#documents-existing")
                wait_text(browser, "Pasta vinculada a este lead")
                assert not browser.find_elements(By.XPATH, "//button[contains(.,'criar pasta')]")
                browser.get("about:blank")
                browser.get(page + "#documents-offline")
                wait_text(browser, "Associe a pasta")
                click(browser, "Pesquisar")
                wait_text(browser, "Nextcloud indisponível.")
                browser.get("about:blank")
                browser.get(page + "#outcomes")
                wait_text(browser, "Home Equity")
                click(browser, "Continuar")
                click(browser, "Continuar")
                click(browser, "Continuar")
                click(browser, "Acompanhar prévias")
                wait_text(browser, "Prévia parcial")
                wait_text(browser, "Ação humana necessária")
                wait_text(browser, "Prévia concluída")
                browser.get("about:blank")
                browser.get(page + "#sfi")
                wait_text(browser, "Financiamento imobiliário")
                cashme = browser.find_element(By.XPATH, "//fieldset[legend='Instituições']//label[contains(.,'CashMe')]/input")
                cashme.click()
                for _ in range(3):
                    click(browser, "Continuar")
                click(browser, "Revisar instituições")
                wait_text(browser, "Pronto para prévia")
                click(browser, "Acompanhar prévias")
                click(browser, "Criar rascunho na CashMe")
                browser.switch_to.alert.dismiss()
                assert "Rascunho CashMe ·" not in browser.find_element(By.TAG_NAME, "body").text
                click(browser, "Criar rascunho na CashMe")
                browser.switch_to.alert.accept()
                wait_text(browser, "Rascunho CashMe · Em execução")
                click(browser, "Visualizar navegador ao vivo")
                wait_text(browser, "Autenticando na CashMe")
                browser.get("about:blank")
                browser.get(page + "#seller")
                wait_text(browser, "Financiamento imobiliário")
                cashme = browser.find_element(By.XPATH, "//fieldset[legend='Instituições']//label[contains(.,'CashMe')]/input")
                cashme.click()
                click(browser, "Continuar")
                wait_text(browser, "Vendedor e proprietário do imóvel — CashMe")
                for label in ("Titularidade do imóvel — CashMe", "Vendedor e proprietário do imóvel — CashMe", "Dados do cônjuge do vendedor"):
                    panel = browser.find_element(By.XPATH, f"//details[summary[contains(.,'{label}')]]")
                    if not panel.get_property("open"):
                        panel.find_element(By.TAG_NAME, "summary").click()
                capture(browser, args.output, "cashme-vendedor-anuente")
                wait_text(browser, "O vendedor será o proprietário associado ao imóvel.")
                buyer_owner = browser.find_element(By.XPATH, "//label[span[contains(.,'O cliente já é o proprietário')]]/select")
                buyer_owner.find_element(By.XPATH, "option[.='Sim']").click()
                WebDriverWait(browser, 5).until(lambda driver: not driver.find_elements(By.XPATH, "//label[span[contains(.,'CPF do vendedor')]]"))
                buyer_owner.find_element(By.XPATH, "option[.='Não']").click()
                WebDriverWait(browser, 5).until(lambda driver: driver.find_elements(By.XPATH, "//label[span[contains(.,'CPF do vendedor')]]"))
                click(browser, "Continuar")
                click(browser, "Continuar")
                click(browser, "Revisar instituições")
                wait_text(browser, "Participantes e titularidade")
                wait_text(browser, "Sem composição de renda")
                capture(browser, args.output, "cashme-revisao-vendedor-anuente")
                click(browser, "Acompanhar prévias")
                wait_text(browser, "Gravação de vendedor, anuente e proprietário aguardando homologação")
                assert not browser.find_element(By.XPATH, "//button[normalize-space(.)='Criar rascunho na CashMe']").is_enabled()
                assert not browser.find_element(By.XPATH, "//button[normalize-space(.)='Submeter proposta']").is_enabled()
                assert not browser.execute_script("return window.bankRequests.some(r=>['submitProposal','cashmeDraft'].includes(r.action))")
                browser.get("about:blank")
                browser.get(page + "#submission-ready")
                wait_text(browser, "Financiamento imobiliário")
                for _ in range(3):
                    click(browser, "Continuar")
                click(browser, "Revisar instituições")
                wait_text(browser, "Revisão concluída.")
                click(browser, "Acompanhar prévias")
                def all_submission_controls_ready(driver):
                    controls = driver.find_elements(By.XPATH, "//button[normalize-space(.)='Submeter proposta']")
                    return len(controls) == 3 and all(control.is_enabled() for control in controls)
                WebDriverWait(browser, 12).until(all_submission_controls_ready)
                capture(browser, args.output, "submissao-disponivel")
                assert not browser.execute_script("return window.bankRequests.some(r=>r.action==='submitProposal')")
            reports = []
            for size in SIZES:
                browser.set_window_size(*size)
                browser.execute_cdp_cmd("Emulation.setDeviceMetricsOverride", {
                    "width": size[0], "height": size[1], "mobile": False, "deviceScaleFactor": 1,
                })
                browser.get("about:blank")
                browser.get(page + "#home")
                reports.append(flow(browser, args.baseline, size, args.output))
    label = "antes" if args.baseline else "depois"
    print(f"Métricas sintéticas {label}: " + json.dumps(reports, ensure_ascii=False))
    if args.output:
        (args.output / f"metricas-{label}.json").write_text(json.dumps(reports, indent=2))


if __name__ == "__main__":
    main()

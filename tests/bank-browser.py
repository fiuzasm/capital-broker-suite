"""Smoke visual offline. Informe no ambiente o Chrome e ChromeDriver locais."""
import os
from pathlib import Path
import subprocess
import tempfile

from selenium import webdriver
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait


def check(browser, folder):
    wait = WebDriverWait(browser, 15)
    def open_page(fragment):
        browser.get("about:blank")
        browser.get((Path(folder) / "index.html").as_uri() + fragment)
    def text(value):
        return wait.until(lambda d: value in d.find_element(By.TAG_NAME, "body").text)
    def click(label):
        wait.until(lambda d: d.find_element(By.XPATH, f"//button[contains(.,'{label}')]")).click()
    open_page("#mfa")
    text("Código do autenticador")
    open_page("#auto")
    text("Auto Equity")
    checkboxes=browser.find_elements(By.XPATH, "//fieldset[legend='Instituições']//input")
    assert [b.is_enabled() for b in checkboxes]==[True,False,False]
    open_page("#sfi")
    text("Financiamento imobiliário")
    browser.find_element(By.XPATH,"//fieldset[legend='Instituições']//label[contains(.,'CashMe')]/input").click()
    text("Criar rascunho na CashMe")
    click("Revisar instituições")
    text("Pronto para prévia")
    click("Criar rascunho na CashMe")
    browser.switch_to.alert.dismiss()
    assert "Rascunho CashMe ·" not in browser.find_element(By.TAG_NAME,"body").text
    click("Criar rascunho na CashMe")
    browser.switch_to.alert.accept()
    text("Rascunho CashMe · Em execução")
    text("Autenticando na CashMe")
    wait.until(lambda d: d.find_elements(By.CSS_SELECTOR, 'img[alt="Navegador da prévia CashMe"]'))
    assert "Autenticando na CashMe" in browser.find_element(By.TAG_NAME,"body").text
    text("Fechar visualização")
    open_page("#home")
    text("Home Equity")
    for box in browser.find_elements(By.XPATH, "//fieldset[legend='Instituições']//input"):
        box.click()
    text("Responsável")
    inputs=browser.find_elements(By.XPATH,"//label[contains(.,'CPF')]/input")
    assert len(inputs)==1 and inputs[0].get_attribute("value")=="00000000000"
    select=browser.find_elements(By.XPATH,"//label[contains(.,'Estado civil')]/select")
    assert len(select)==1
    select[0].find_element(By.XPATH,"option[.='Casado']").click()
    click("Revisar instituições")
    text("obrigatorio")
    browser.find_element(By.XPATH,"//label[contains(.,'Responsável')]/input").send_keys("Equipe fictícia")
    click("Revisar instituições")
    text("Executar prévias (3)")
    click("Executar prévias")
    text("Fechar visualização")
    assert len(browser.find_elements(By.XPATH,"//button[.='Fechar visualização']"))==3
    open_page("#retry")
    text("Prévia CashMe anterior falhou.")
    def option(bank):
        return browser.find_element(By.XPATH,f"//fieldset[legend='Instituições']//label[contains(.,'{bank}')]/input")
    assert option("CashMe").is_enabled() and option("CashMe").is_selected()
    assert option("Creditas").is_selected() and not option("Creditas").is_enabled()
    option("CashMe").click()
    assert not option("CashMe").is_selected()
    option("Galleria").click()
    text("Responsável")
    browser.find_element(By.XPATH,"//label[contains(.,'Estado civil')]/select").find_element(By.XPATH,"option[.='Casado']").click()
    browser.find_element(By.XPATH,"//label[contains(.,'Responsável')]/input").send_keys("Equipe fictícia")
    click("Revisar instituições")
    text("Executar prévias (1)")
    click("Executar prévias")
    text("Fechar visualização")
    requests=browser.execute_script("return window.bankRequests.filter(r=>['prepare','validate','preview'].includes(r.action))")
    assert any(r["action"]=="preview" for r in requests)
    assert {r["bank"] for r in requests}=={"galleria"}
    option("CashMe").click()
    text("Prévia CashMe anterior falhou.")
    open_page("#legacyGalleria")
    text("Histórico de simulação local")
    browser.find_element(By.XPATH,"//label[contains(.,'Estado civil')]/select").find_element(By.XPATH,"option[.='Casado']").click()
    browser.find_element(By.XPATH,"//label[contains(.,'Responsável')]/input").send_keys("Equipe fictícia")
    click("Revisar dados para reexecutar no Galleria")
    text("Reexecutar prévia no portal Galleria")
    click("Reexecutar prévia no portal Galleria")
    text("Fechar visualização")
    assert browser.execute_script("return window.bankRequests.filter(r=>r.action==='preview').map(r=>r.bank)")==["galleria"]
    print("MFA, modalidade do lead, três prévias e exclusão de uma prévia anterior verificados.")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as directory:
        subprocess.run(["node","tests/bank-browser.fixture.mjs",directory], check=True)
        options=webdriver.ChromeOptions()
        options.binary_location=os.environ["TEST_CHROME"]
        options.add_argument("--headless=new")
        options.add_argument("--disable-dev-shm-usage")
        options.add_argument("--no-proxy-server")
        with webdriver.Chrome(options=options,service=Service(os.environ["TEST_CHROMEDRIVER"])) as browser:
            check(browser,directory)

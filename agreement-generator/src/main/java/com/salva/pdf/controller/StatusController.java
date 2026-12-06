package com.salva.pdf.controller;

import com.salva.pdf.bot.AgreementGeneratorBot;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.telegram.telegrambots.meta.api.methods.GetMe;
import org.telegram.telegrambots.meta.api.objects.User;
import org.telegram.telegrambots.meta.generics.BotSession;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Health of this service and of its Telegram bot, for the main app's status panel.
 * The Telegram check asks Telegram who the bot is (getMe), so a revoked token or no internet shows up here.
 */
@Slf4j
@RestController
public class StatusController {

    private final ObjectProvider<AgreementGeneratorBot> bot;
    private final ObjectProvider<BotSession> session;

    public StatusController(ObjectProvider<AgreementGeneratorBot> bot, ObjectProvider<BotSession> session) {
        this.bot = bot;
        this.session = session;
    }

    @GetMapping("/api/status")
    public Map<String, Object> status() {
        Map<String, Object> telegram = new LinkedHashMap<>();
        AgreementGeneratorBot agreementBot = bot.getIfAvailable();
        telegram.put("enabled", agreementBot != null);
        if (agreementBot != null) {
            BotSession botSession = session.getIfAvailable();
            telegram.put("polling", botSession != null && botSession.isRunning());
            try {
                User me = agreementBot.execute(new GetMe());
                telegram.put("connected", true);
                telegram.put("username", me.getUserName());
            } catch (Exception e) {
                log.warn("Telegram getMe failed: {}", e.getMessage());
                telegram.put("connected", false);
                telegram.put("username", agreementBot.getBotUsername());
                telegram.put("error", "Não foi possível falar com o Telegram (token inválido ou sem internet).");
            }
        }
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("status", "UP");
        result.put("telegram", telegram);
        return result;
    }
}

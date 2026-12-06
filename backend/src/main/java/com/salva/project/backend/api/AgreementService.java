package com.salva.project.backend.api;

import java.net.http.HttpClient;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;

/**
 * Talks to the agreement-generator service (PDF terms + Telegram bot). The browser never reaches it
 * directly: only the fields below are forwarded, always to the one template, so the service's open
 * API is not exposed through this app.
 */
@Service
public class AgreementService {

	private static final Logger log = LoggerFactory.getLogger(AgreementService.class);

	static final String TEMPLATE = "agreement-template.html";

	/** Fields the "Termo de autorização de transporte" template understands. */
	static final List<String> FIELDS = List.of(
		"tutor", "cpf", "telefone", "email", "endereco", "bairro", "cep", "cidade",
		"paciente", "especie", "raca", "sexo", "idade", "dia", "mes", "ano", "cidadeAssinatura");

	private static final int MAX_LENGTH = 200;

	private final RestClient client;

	public AgreementService(@Value("${app.agreements.url}") String baseUrl) {
		HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build();
		JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(http);
		factory.setReadTimeout(Duration.ofSeconds(30));
		this.client = RestClient.builder().baseUrl(baseUrl).requestFactory(factory).build();
	}

	public record Status(boolean generatorUp, Object telegram, String error, Instant checkedAt) {
	}

	public Status status() {
		try {
			Map<String, Object> body = client.get().uri("/api/status")
				.retrieve().body(new ParameterizedTypeReference<Map<String, Object>>() { });
			return new Status(true, body == null ? null : body.get("telegram"), null, Instant.now());
		} catch (Exception e) {
			log.warn("agreement-generator unreachable: {}", e.getMessage());
			return new Status(false, null, "O gerador de termos não está respondendo.", Instant.now());
		}
	}

	/** imageConsent: "SIM", "NAO" or empty (left blank for the tutor to mark by hand). */
	public byte[] pdf(Map<String, String> input, String imageConsent) {
		Map<String, Object> fields = new LinkedHashMap<>();
		for (String name : FIELDS) {
			String value = input == null ? null : input.get(name);
			if (value != null && !value.isBlank()) {
				String trimmed = value.trim();
				if (trimmed.length() > MAX_LENGTH) {
					throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "O campo " + name + " é longo demais.");
				}
				fields.put(name, trimmed);
			}
		}
		if ("SIM".equalsIgnoreCase(imageConsent)) {
			fields.put("autorizo", "X");
		} else if ("NAO".equalsIgnoreCase(imageConsent)) {
			fields.put("naoAutorizo", "X");
		}

		try {
			byte[] pdf = client.post().uri("/api/pdf/generate")
				.contentType(MediaType.APPLICATION_JSON)
				.body(Map.of("template", TEMPLATE, "fields", fields))
				.retrieve().body(byte[].class);
			if (pdf == null || pdf.length == 0) {
				throw new IllegalStateException("empty PDF");
			}
			return pdf;
		} catch (Exception e) {
			log.warn("agreement PDF failed: {}", e.getMessage());
			throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
				"Não foi possível gerar o PDF agora. Verifique se o gerador de termos está ligado.");
		}
	}
}

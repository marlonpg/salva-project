package com.salva.project.backend.api;

import java.time.LocalDate;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;

/** The e-mails a client gets when the team answers their transport request. */
final class RequestMessages {

	private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd/MM/yyyy");
	private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("HH:mm");

	private RequestMessages() {
	}

	static String approvedSubject(LocalDate date) {
		return "Transporte confirmado - " + date.format(DATE);
	}

	static String approvedBody(String fullName, LocalDate date, LocalTime time, String patient) {
		return "Olá, " + firstName(fullName) + "! Tudo bem?\n\n"
			+ "Seu pedido de transporte foi confirmado:\n\n"
			+ "Data: " + date.format(DATE) + "\n"
			+ (time != null ? "Horário: " + time.format(TIME) + "\n" : "Horário: a combinar com a Equipe Salva\n")
			+ (patient != null && !patient.isBlank() ? "Paciente: " + patient + "\n" : "")
			+ "\nAntes do transporte enviaremos o termo de autorização para assinatura.\n"
			+ "Qualquer dúvida, é só responder a este e-mail.\n\n"
			+ "Obrigado!\n"
			+ "Equipe Salva.";
	}

	static String rejectedSubject(LocalDate date) {
		return "Pedido de transporte - " + date.format(DATE);
	}

	static String rejectedBody(String fullName, LocalDate date, String reason) {
		return "Olá, " + firstName(fullName) + "! Tudo bem?\n\n"
			+ "Infelizmente não conseguiremos atender o seu pedido de transporte para " + date.format(DATE) + ".\n"
			+ (reason != null && !reason.isBlank() ? "\nMotivo: " + reason.trim() + "\n" : "")
			+ "\nSe quiser, responda a este e-mail para combinarmos outra data.\n\n"
			+ "Obrigado!\n"
			+ "Equipe Salva.";
	}

	private static String firstName(String fullName) {
		return fullName == null || fullName.isBlank() ? "" : fullName.trim().split("\\s+")[0];
	}
}

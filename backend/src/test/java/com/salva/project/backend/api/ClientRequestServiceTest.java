package com.salva.project.backend.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDate;
import java.time.LocalTime;

import org.junit.jupiter.api.Test;

import com.salva.project.backend.domain.Person;
import com.salva.project.backend.domain.TransportRequest;

class ClientRequestServiceTest {

	@Test
	void answersGoToTheContactWhenItIsAnEmail() {
		TransportRequest request = new TransportRequest();
		Person person = new Person();
		person.setEmail("cadastro@x.com");
		request.setRequesterPerson(person);
		request.setRequesterEmail("login@x.com");

		request.setContact(" contato@x.com ");
		assertEquals("contato@x.com", ClientRequestService.recipientFor(request));

		request.setContact("(11) 99999-0000");
		assertEquals("cadastro@x.com", ClientRequestService.recipientFor(request));

		person.setEmail(null);
		assertEquals("login@x.com", ClientRequestService.recipientFor(request));
	}

	@Test
	void messagesUseTheFirstNameAndSayWhenTheTimeIsOpen() {
		String approved = RequestMessages.approvedBody("Ana Souza", LocalDate.of(2026, 12, 20), null, "Thor");
		assertTrue(approved.startsWith("Olá, Ana!"));
		assertTrue(approved.contains("20/12/2026"));
		assertTrue(approved.contains("a combinar"));
		assertTrue(RequestMessages.approvedBody("Ana", LocalDate.of(2026, 12, 20), LocalTime.of(9, 5), null).contains("09:05"));
		assertTrue(RequestMessages.rejectedBody("Ana", LocalDate.of(2026, 12, 20), "Sem equipe").contains("Motivo: Sem equipe"));
	}
}

package service

import (
	"log"
	"yourapp/internal/util"
)

type EmailWorker struct {
	emailService EmailService
	rabbitMQ     *util.RabbitMQClient
}

func NewEmailWorker(emailService EmailService, rabbitMQ *util.RabbitMQClient) *EmailWorker {
	return &EmailWorker{
		emailService: emailService,
		rabbitMQ:     rabbitMQ,
	}
}

func (w *EmailWorker) Start() error {
	log.Println("Email worker started, waiting for messages...")

	go w.rabbitMQ.ConsumeEmails(func(msg util.EmailMessage) error {
		log.Printf("Processing email: Type=%s, To=%s", msg.Type, msg.To)

		switch msg.Type {
		case "otp":
			return w.emailService.SendOTPEmail(msg.To, msg.Body)
		case "reset_password":
			return w.emailService.SendResetPasswordEmail(msg.To, msg.Body)
		case "verification":
			return w.emailService.SendVerificationEmail(msg.To, msg.Body)
		case "welcome":
			return w.emailService.SendWelcomeEmail(msg.To, msg.Subject)
		default:
			return w.emailService.SendOTPEmail(msg.To, msg.Body)
		}
	})

	return nil
}

func (w *EmailWorker) Stop() {
	log.Println("Stopping email worker...")
}

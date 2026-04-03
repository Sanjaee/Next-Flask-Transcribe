package util

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"time"

	"yourapp/internal/config"

	"github.com/redis/go-redis/v9"
)

type RabbitMQClient struct {
	client *redis.Client
	config *config.Config
	ctx    context.Context
}

type EmailMessage struct {
	To      string `json:"to"`
	Subject string `json:"subject"`
	Body    string `json:"body"`
	Type    string `json:"type"`
}

const (
	EmailQueueName = "email_queue"
)

func NewRabbitMQClient(cfg *config.Config) (*RabbitMQClient, error) {
	addr := fmt.Sprintf("%s:%s", cfg.RedisHost, cfg.RedisPort)

	client := redis.NewClient(&redis.Options{
		Addr:     addr,
		Password: cfg.RedisPassword,
		DB:       1,
	})

	ctx := context.Background()
	if err := client.Ping(ctx).Err(); err != nil {
		return nil, fmt.Errorf("failed to connect to Redis: %w", err)
	}

	log.Printf("Redis email queue connected at %s", addr)

	return &RabbitMQClient{
		client: client,
		config: cfg,
		ctx:    ctx,
	}, nil
}

func (r *RabbitMQClient) PublishEmail(message EmailMessage) error {
	body, err := json.Marshal(message)
	if err != nil {
		return fmt.Errorf("failed to marshal message: %w", err)
	}

	if err := r.client.LPush(r.ctx, EmailQueueName, body).Err(); err != nil {
		return fmt.Errorf("failed to publish message: %w", err)
	}

	log.Printf("Email message published to queue: %s -> %s", message.Type, message.To)
	return nil
}

func (r *RabbitMQClient) ConsumeEmails(handler func(EmailMessage) error) {
	for {
		result, err := r.client.BRPop(r.ctx, 5*time.Second, EmailQueueName).Result()
		if err != nil {
			if err == redis.Nil {
				continue
			}
			log.Printf("Error consuming from Redis queue: %v", err)
			time.Sleep(2 * time.Second)
			continue
		}

		if len(result) < 2 {
			continue
		}

		var msg EmailMessage
		if err := json.Unmarshal([]byte(result[1]), &msg); err != nil {
			log.Printf("Error unmarshaling email message: %v", err)
			continue
		}

		if err := handler(msg); err != nil {
			log.Printf("Error processing email: %v, re-queuing...", err)
			r.client.LPush(r.ctx, EmailQueueName, result[1])
		}
	}
}

func (r *RabbitMQClient) GetChannel() interface{} {
	return r.client
}

func (r *RabbitMQClient) GetQueueName() string {
	return EmailQueueName
}

func (r *RabbitMQClient) Close() error {
	if r.client != nil {
		return r.client.Close()
	}
	return nil
}
